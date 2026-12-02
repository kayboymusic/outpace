import { createPhoenixClient, decodeTrader, baseLots, quoteLots, OrderFlags, Side } from "@ellipsis-labs/rise";
import * as kit from "@solana/kit";
import { matchesExpected, priceText, type Dir, type Positions } from "./rules";

export type Rpc = <T = any>(method: string, params: unknown[]) => Promise<T>;
export type Order = { symbol: string; assetId: string; dir: Dir; lots: bigint; limit: number; reduceOnly: boolean };
export type Account = { trader: string; positions: Positions; collateralUsd: number };
export type Prepared = { transaction: Uint8Array; lastValidBlockHeight: number };

/** An error whose message is safe to show to the user. */
export class TradeError extends Error { constructor(message: string, readonly code?: number) { super(message); } }
export class RpcError extends Error { constructor(message: string, readonly code?: number) { super(message); } }

const MAX_CU = 1_400_000;
const CU_PRICE = 20_000n; // micro-lamports; at most about 0.00003 SOL per trade
const COMPUTE = kit.address("ComputeBudget111111111111111111111111111111");
const REASONS: Record<number, string> = {
  24578: "Phoenix can't fill every side at your price limit right now. Try a smaller amount or wait for prices to settle.",
  24581: "This market has reached its open-interest limit, so it can't take this order.",
  24588: "A position changed or has already closed. Refresh before trying again.",
  24580: "This order would do more than reduce your position. Refresh before trying again.",
  20481: "You don't have enough collateral in Phoenix for this trade.",
  16390: "One of these markets needs a separate isolated account, which this app doesn't support yet.",
};

export function explain(err: unknown): TradeError {
  const ix = (err as any)?.InstructionError;
  const code = Array.isArray(ix) ? ix[1]?.Custom : undefined;
  if (typeof code === "number") return new TradeError(REASONS[code] ?? `Phoenix rejected this trade (code ${code}).`, code);
  const text = JSON.stringify(err);
  if (/InsufficientFundsForFee|InvalidAccountForFee|AccountNotFound|InsufficientFundsForRent/.test(text)) return new TradeError("Your wallet needs a little SOL to pay Solana network fees.");
  if (/BlockhashNotFound/.test(text)) return new TradeError("The Solana network was busy. Try again.");
  if (/ComputationalBudgetExceeded|ProgramFailedToComplete/.test(text)) return new TradeError("This trade needs more processing than Solana allows. Try a different pair.");
  console.warn("[outpace] unrecognised trade error", err); // for debugging; never shown to the user
  return new TradeError("The trade failed its check. Refresh and try again.");
}

function parseAccount(trader: string, base64: string): Account {
  const t = decodeTrader(kit.getBase64Encoder().encode(base64) as Uint8Array) as any;
  const raw = t.positions;
  const list: any[] = Array.isArray(raw) ? raw : typeof raw?.entries === "function" ? [...raw.entries()] : raw?.entries ?? [];
  const positions: Positions = new Map();
  for (const e of list) {
    const [id, p] = Array.isArray(e) ? e : [e.key, e.value];
    const lots = BigInt(p.baseLotPosition);
    if (lots !== 0n) positions.set(String(id), lots);
  }
  return { trader, positions, collateralUsd: Number(t.state.quoteLotCollateral) / 1e6 };
}

function budget(tag: 2 | 3, value: bigint) {
  const data = new Uint8Array(tag === 2 ? 5 : 9);
  data[0] = tag;
  const view = new DataView(data.buffer);
  if (tag === 2) view.setUint32(1, Number(value), true); else view.setBigUint64(1, value, true);
  return { programAddress: COMPUTE, data };
}

export function createTrading(rpc: Rpc, rpcUrl: string) {
  const client = createPhoenixClient({ rpcUrl, exchangeMetadata: { stream: false } });
  let ready: Promise<unknown> | null = null;
  const start = () => (ready ??= client.exchange.ready().catch((e: unknown) => { ready = null; throw e; }));

  async function loadAccount(wallet: string): Promise<Account | null> {
    const trader = String(await client.pda.getTraderAddress({ authority: wallet as any, traderPdaIndex: 0, subaccountIndex: 0 } as any));
    const r = await rpc("getAccountInfo", [trader, { encoding: "base64", commitment: "confirmed" }]);
    return r.value ? parseAccount(trader, r.value.data[0]) : null;
  }

  async function instruction(wallet: string, o: Order) {
    if (o.lots <= 0n) throw new TradeError("The amount is too small for one of these markets.");
    const p: any = await client.orderPackets.buildMarketOrderPacket({
      symbol: o.symbol as any, side: o.dir === "buy" ? Side.Bid : Side.Ask, baseUnits: "1000", // replaced just below with exact lots
      priceLimitUsd: priceText(o.limit), orderFlags: o.reduceOnly ? OrderFlags.ReduceOnly : OrderFlags.None,
    });
    p.numBaseLots = baseLots(o.lots);
    p.minBaseLotsToFill = baseLots(o.lots); // fill everything or fail the whole transaction
    p.minQuoteLotsToFill = quoteLots(1n);
    return client.ixs.buildPlaceMarketOrder({ authority: wallet as any, symbol: o.symbol as any, orderPacket: p, traderPdaIndex: 0, traderSubaccountIndex: 0 });
  }

  function compile(wallet: string, ixs: any[], blockhash: string, lastValidBlockHeight: number, units: number) {
    const msg = kit.pipe(kit.createTransactionMessage({ version: 0 }),
      (m) => kit.setTransactionMessageFeePayer(kit.address(wallet), m),
      (m) => kit.setTransactionMessageLifetimeUsingBlockhash({ blockhash: blockhash as kit.Blockhash, lastValidBlockHeight: BigInt(lastValidBlockHeight) }, m),
      (m) => kit.appendTransactionMessageInstructions([budget(2, BigInt(units)), budget(3, CU_PRICE), ...ixs], m));
    return new Uint8Array(kit.getTransactionEncoder().encode(kit.compileTransaction(msg as any)));
  }

  /** Build and simulate. Throws unless the result is exactly the position changes we asked for. */
  async function prepare(wallet: string, orders: Order[]): Promise<Prepared> {
    if (orders.length < 1 || orders.length > 2) throw new TradeError("A trade must have one or two orders.");
    await start();
    const ixs = await Promise.all(orders.map((o) => instruction(wallet, o)));
    const before = await loadAccount(wallet);
    if (!before) throw new TradeError("This wallet doesn't have a Phoenix account yet.");
    const { value: bh } = await rpc("getLatestBlockhash", [{ commitment: "confirmed" }]);
    const trial = compile(wallet, ixs, bh.blockhash, bh.lastValidBlockHeight, MAX_CU);
    const sim = (await rpc("simulateTransaction", [kit.getBase64Decoder().decode(trial), {
      encoding: "base64", sigVerify: false, commitment: "confirmed", accounts: { encoding: "base64", addresses: [before.trader] },
    }])).value;
    if (sim.err) throw explain(sim.err);
    const data = sim.accounts?.[0]?.data?.[0];
    if (!data) throw new TradeError("The trade couldn't be checked, so it was stopped.");
    const changes = new Map<string, bigint>();
    for (const o of orders) changes.set(o.assetId, (changes.get(o.assetId) ?? 0n) + (o.dir === "buy" ? o.lots : -o.lots));
    if (!matchesExpected(before.positions, parseAccount(before.trader, data).positions, changes))
      throw new TradeError("Your positions changed while this trade was being checked, so it was stopped. Refresh and try again.");
    const units = Math.min(MAX_CU, Math.ceil(sim.unitsConsumed * 1.25));
    return { transaction: compile(wallet, ixs, bh.blockhash, bh.lastValidBlockHeight, units), lastValidBlockHeight: bh.lastValidBlockHeight };
  }

  return { loadAccount, prepare, dispose: () => client.dispose() };
}
export type Trading = ReturnType<typeof createTrading>;

/** The first signature in a signed transaction is its ID. */
export function signatureOf(signed: Uint8Array): string {
  if (signed[0] !== 1 || signed.length < 65) throw new TradeError("The wallet returned an unexpected transaction.");
  const sig = signed.slice(1, 65);
  if (sig.every((b) => b === 0)) throw new TradeError("The wallet didn't sign the transaction.");
  return kit.getBase58Decoder().decode(sig);
}

export type Outcome = { status: "confirmed" } | { status: "failed"; message: string } | { status: "expired" } | { status: "unknown" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Look up a sent transaction. "unknown" means: do NOT let the user try again yet. */
export async function checkOutcome(rpc: Rpc, signature: string, lastValidBlockHeight: number): Promise<Outcome> {
  const status = async () => (await rpc("getSignatureStatuses", [[signature], { searchTransactionHistory: true }])).value[0];
  const read = (s: any): Outcome | null => !s ? null
    : s.err ? { status: "failed", message: explain(s.err).message }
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

/** Send the same signed transaction until there is an answer. Resending it can never trade twice. */
export async function sendAndConfirm(rpc: Rpc, signed: Uint8Array, signature: string, lastValidBlockHeight: number, timeoutMs = 45_000, gapMs = 2_000): Promise<Outcome> {
  const payload = kit.getBase64Decoder().decode(signed);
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

export function httpRpc(url: string): Rpc {
  return async <T,>(method: string, params: unknown[]): Promise<T> => {
    for (let i = 0; ; i++) {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(25_000) });
      const j: any = await r.json().catch(() => null);
      const limited = r.status === 429 || j?.error?.code === 429;
      if (limited && i < 4 && method !== "sendTransaction") { await wait(1500 * (i + 1)); continue; }
      if (j?.error) throw new RpcError(j.error.message ?? "Solana network error", j.error.code);
      if (!r.ok || !j) throw new RpcError(`Solana network error (${r.status})`, r.status);
      return j.result as T;
    }
  };
}
