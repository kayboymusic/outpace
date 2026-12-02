// Trading rules with no network or UI, so each one can be unit tested.
export type Level = [price: number, size: number];
export type Book = { bids: Level[]; asks: Level[] };
export type Dir = "buy" | "sell";

/** Beta safety cap. Unaudited software should not be used for large trades. */
export const MAX_USD_PER_SIDE = 250;
export const MIN_USD_PER_SIDE = 5;
/** Above this size difference the two sides no longer balance, so the trade is blocked. */
export const MAX_IMBALANCE = 0.05;

export const abs = (x: bigint) => (x < 0n ? -x : x);

export function usdToLots(usd: number, price: number, lotDecimals: number): bigint {
  if (!(usd > 0) || !(price > 0)) return 0n;
  return BigInt(Math.floor((usd / price) * 10 ** lotDecimals + 1e-9));
}
export const lotsToUnits = (lots: bigint, lotDecimals: number) => Number(lots) / 10 ** lotDecimals;

/** Worst price accepted. Buying pays at most this; selling gets at least this. */
export function limitPrice(best: number, dir: Dir, slippage: number): number {
  return dir === "buy" ? best * (1 + slippage) : best * (1 - slippage);
}

/** Plain decimal text: the SDK does not need to handle values like "1e-7". */
export function priceText(p: number): string {
  if (!(p > 0)) throw new Error("Price must be above zero");
  const decimals = Math.min(12, Math.max(2, 6 - Math.floor(Math.log10(p)) - 1));
  return p.toFixed(decimals);
}

export type Fill = { ok: true; avg: number; best: number; limit: number; impact: number } | { ok: false; reason: "empty" | "depth" };

/** Walk the order book and check the whole size is available within the limit. */
export function estimateFill(book: Book, dir: Dir, units: number, slippage: number): Fill {
  const levels = dir === "buy" ? book.asks : book.bids;
  const best = levels[0]?.[0];
  if (!best || !(units > 0)) return { ok: false, reason: "empty" };
  const limit = limitPrice(best, dir, slippage);
  let left = units, cost = 0;
  for (const [price, size] of levels) {
    if (dir === "buy" ? price > limit : price < limit) break;
    const take = Math.min(left, size);
    cost += take * price;
    left -= take;
    if (left <= units * 1e-9) {
      const avg = cost / units;
      return { ok: true, avg, best, limit, impact: Math.abs(avg / best - 1) };
    }
  }
  return { ok: false, reason: "depth" };
}

export function imbalance(a: number, b: number): number {
  const big = Math.max(a, b);
  return big > 0 ? Math.abs(a - b) / big : 1;
}

export type Pair = {
  id: string;
  wallet: string;
  long: { symbol: string; assetId: string; lots: string; entry: number; lotDecimals: number };
  short: { symbol: string; assetId: string; lots: string; entry: number; lotDecimals: number };
  openedAt: number;
  signature: string;
};

export type PairState = "paired" | "long-only" | "short-only" | "changed" | "closed";
export type Positions = Map<string, bigint>;

/** Compare what we opened with what the chain says now. The chain always wins. */
export function pairState(pair: Pair, positions: Positions): PairState {
  const l = positions.get(pair.long.assetId) ?? 0n;
  const s = positions.get(pair.short.assetId) ?? 0n;
  const hasLong = l > 0n, hasShort = s < 0n;
  if (!hasLong && !hasShort) return l === 0n && s === 0n ? "closed" : "changed";
  if (!hasShort) return s === 0n ? "long-only" : "changed";
  if (!hasLong) return l === 0n ? "short-only" : "changed";
  return l === BigInt(pair.long.lots) && -s === BigInt(pair.short.lots) ? "paired" : "changed";
}

export type CloseLeg = { symbol: string; assetId: string; dir: Dir; lots: bigint; lotDecimals: number };

/**
 * What to close: never more than we opened, never more than is there,
 * and nothing on a side that is gone or now points the other way.
 */
export function closeLegs(pair: Pair, positions: Positions): CloseLeg[] {
  const legs: CloseLeg[] = [];
  const min = (a: bigint, b: bigint) => (a < b ? a : b);
  const l = positions.get(pair.long.assetId) ?? 0n;
  const s = positions.get(pair.short.assetId) ?? 0n;
  const { long, short } = pair;
  if (l > 0n) legs.push({ symbol: long.symbol, assetId: long.assetId, dir: "sell", lots: min(BigInt(long.lots), l), lotDecimals: long.lotDecimals });
  if (s < 0n) legs.push({ symbol: short.symbol, assetId: short.assetId, dir: "buy", lots: min(BigInt(short.lots), -s), lotDecimals: short.lotDecimals });
  return legs;
}

/** v1 refuses to add to an existing position, because Phoenix would merge the two. */
export function overlapping(assetIds: string[], positions: Positions): string[] {
  return assetIds.filter((id) => (positions.get(id) ?? 0n) !== 0n);
}

/** True only if every position is exactly what the trade should produce. */
export function matchesExpected(before: Positions, after: Positions, changes: Map<string, bigint>): boolean {
  for (const id of new Set([...before.keys(), ...after.keys(), ...changes.keys()])) {
    if ((after.get(id) ?? 0n) !== (before.get(id) ?? 0n) + (changes.get(id) ?? 0n)) return false;
  }
  return true;
}

/** Dollars per day at the current yearly rates. Positive = you pay. When a rate is positive, longs pay and shorts receive. */
export const fundingPerDay = (longUsd: number, shortUsd: number, longRate: number, shortRate: number) =>
  (longUsd * longRate - shortUsd * shortRate) / 100 / 365;
