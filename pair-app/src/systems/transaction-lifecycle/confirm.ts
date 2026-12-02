import { AppError, fromTransactionError } from "../../domain/errors";
import { RpcError, type Rpc } from "../../infrastructure/solana/rpc-adapter";
import { toBase58, toBase64 } from "../../infrastructure/solana/transaction-builder";
import { wait } from "../../shared/time";

/** The first signature in a signed transaction is its ID. */
export function signatureOf(signed: Uint8Array): string {
  if (signed[0] !== 1 || signed.length < 65) throw new AppError("SIMULATION_FAILED", "The wallet returned an unexpected transaction.");
  const sig = signed.slice(1, 65);
  if (sig.every((b) => b === 0)) throw new AppError("SIGNATURE_REJECTED", "The wallet didn't sign the transaction.");
  return toBase58(sig);
}

export type Outcome = { status: "confirmed" } | { status: "failed"; message: string } | { status: "expired" } | { status: "unknown" };

/** Look up a sent transaction. "unknown" means: do NOT let the user try again yet (ADR-015). */
export async function checkOutcome(rpc: Rpc, signature: string, lastValidBlockHeight: number): Promise<Outcome> {
  const status = async () => (await rpc<any>("getSignatureStatuses", [[signature], { searchTransactionHistory: true }])).value[0];
  const read = (s: any): Outcome | null => !s ? null
    : s.err ? { status: "failed", message: fromTransactionError(s.err).message }
    : s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized" ? { status: "confirmed" } : null;
  try {
    const first = await status();
    const done = read(first);
    if (done) return done;
    if (first) return { status: "unknown" }; // seen, but not confirmed yet
    const height: number = await rpc("getBlockHeight", [{ commitment: "finalized" }]);
    // Extra 150 blocks in case the wallet replaced the blockhash with a newer one.
    if (height <= lastValidBlockHeight + 150) return { status: "unknown" };
    const last = await status(); // it may have landed between the two checks
    return last ? read(last) ?? { status: "unknown" } : { status: "expired" };
  } catch { return { status: "unknown" }; }
}

/** Send the same signed transaction until there is an answer. Resending identical bytes can never trade twice. */
export async function sendAndConfirm(rpc: Rpc, signed: Uint8Array, signature: string, lastValidBlockHeight: number, timeoutMs = 45_000, gapMs = 2_000): Promise<Outcome> {
  const payload = toBase64(signed);
  const end = Date.now() + timeoutMs;
  let reached = false; // true once any send might have got through
  do {
    try {
      await rpc("sendTransaction", [payload, { encoding: "base64", skipPreflight: reached, preflightCommitment: "confirmed", maxRetries: 0 }]);
      reached = true;
    } catch (e) {
      // -32002 on the very first send = rejected before being broadcast. Any other error might have been sent.
      if (!reached && e instanceof RpcError && e.code === -32002) return { status: "failed", message: "Prices moved before the trade was sent. Review it and try again." };
      reached = true;
    }
    await wait(gapMs);
    const o = await checkOutcome(rpc, signature, lastValidBlockHeight);
    if (o.status !== "unknown") return o;
  } while (Date.now() < end);
  return { status: "unknown" };
}
