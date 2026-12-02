import * as kit from "@solana/kit";

const COMPUTE_BUDGET = kit.address("ComputeBudget111111111111111111111111111111");

/** Compute Budget program: tag 2 = SetComputeUnitLimit (u32), tag 3 = SetComputeUnitPrice (u64 micro-lamports). */
export function computeBudgetInstruction(tag: 2 | 3, value: bigint) {
  const data = new Uint8Array(tag === 2 ? 5 : 9);
  data[0] = tag;
  const view = new DataView(data.buffer);
  if (tag === 2) view.setUint32(1, Number(value), true); else view.setBigUint64(1, value, true);
  return { programAddress: COMPUTE_BUDGET, data };
}

/** One v0 transaction: compute limit, priority fee, then the order instructions, in that order. */
export function compileTransaction(opts: {
  feePayer: string; instructions: any[]; blockhash: string; lastValidBlockHeight: number;
  computeUnits: number; priorityFeeMicroLamports: bigint;
}): Uint8Array {
  const msg = kit.pipe(kit.createTransactionMessage({ version: 0 }),
    (m) => kit.setTransactionMessageFeePayer(kit.address(opts.feePayer), m),
    (m) => kit.setTransactionMessageLifetimeUsingBlockhash({ blockhash: opts.blockhash as kit.Blockhash, lastValidBlockHeight: BigInt(opts.lastValidBlockHeight) }, m),
    (m) => kit.appendTransactionMessageInstructions([
      computeBudgetInstruction(2, BigInt(opts.computeUnits)),
      computeBudgetInstruction(3, opts.priorityFeeMicroLamports),
      ...opts.instructions,
    ], m));
  return new Uint8Array(kit.getTransactionEncoder().encode(kit.compileTransaction(msg as any)));
}

export const toBase64 = (bytes: Uint8Array) => kit.getBase64Decoder().decode(bytes);
export const fromBase64 = (b64: string) => kit.getBase64Encoder().encode(b64) as Uint8Array;
export const toBase58 = (bytes: Uint8Array) => kit.getBase58Decoder().decode(bytes);
