import type { OrderBook, Side } from "../../domain/contracts";

/** Round down to whole base lots, so a quote never asks for more than the notional allows. */
export function usdToLots(usd: number, price: number, lotDecimals: number): bigint {
  if (!(usd > 0) || !(price > 0)) return 0n;
  return BigInt(Math.floor((usd / price) * 10 ** lotDecimals + 1e-9));
}
export const lotsToUnits = (lots: bigint, lotDecimals: number) => Number(lots) / 10 ** lotDecimals;

/** Worst price accepted. Buying pays at most this; selling gets at least this. */
export function limitPrice(best: number, side: Side, slippage: number): number {
  return side === "buy" ? best * (1 + slippage) : best * (1 - slippage);
}

/** Plain decimal text: the SDK does not need to handle values like "1e-7". The SDK then rounds to ticks by side. */
export function priceText(p: number): string {
  if (!(p > 0)) throw new Error("Price must be above zero");
  const decimals = Math.min(12, Math.max(2, 6 - Math.floor(Math.log10(p)) - 1));
  return p.toFixed(decimals);
}

export type Fill = { ok: true; avg: number; best: number; limit: number; impact: number } | { ok: false; reason: "empty" | "depth" };

/** Walk the book (asks to buy, bids to sell) and check the whole size is available within the limit. */
export function estimateFill(book: OrderBook, side: Side, units: number, slippage: number): Fill {
  const levels = side === "buy" ? book.asks : book.bids;
  const best = levels[0]?.[0];
  if (!best || !(units > 0)) return { ok: false, reason: "empty" };
  const limit = limitPrice(best, side, slippage);
  let left = units, cost = 0;
  for (const [price, size] of levels) {
    if (side === "buy" ? price > limit : price < limit) break;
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

/** Size difference between the two sides as a fraction of the larger one. */
export function imbalance(a: number, b: number): number {
  const big = Math.max(a, b);
  return big > 0 ? Math.abs(a - b) / big : 1;
}

export interface LegPrice { price: number; lotDecimals: number }
const lotUsd = (l: LegPrice) => l.price / 10 ** l.lotDecimals;

export interface SizeBounds { minUsd?: number; maxUsd?: number; maxImbalance?: number }

/**
 * Whole lots for both sides at about `usd` each. Rounding each side down on its own leaves small pairs uneven
 * (one ETH lot is worth more than two SOL lots), so the side with the bigger lot sets the size and the other side
 * matches its dollar value as closely as its lots allow. Of the sizes within 20% of `usd` (and within the bounds),
 * the closest one that stays within `maxImbalance` wins; failing that, the closest one.
 */
export function matchedLots(usd: number, long: LegPrice, short: LegPrice, { minUsd = 0, maxUsd = Infinity, maxImbalance = Infinity }: SizeBounds = {}): [bigint, bigint] {
  const lu = lotUsd(long), su = lotUsd(short);
  if (!(usd > 0) || !(lu > 0) || !(su > 0)) return [0n, 0n];
  const longSets = lu >= su;
  const [cu, fu] = longSets ? [lu, su] : [su, lu];
  const kMin = Math.max(1, Math.ceil(minUsd / cu - 1e-9)), kMax = Math.floor(maxUsd / cu + 1e-9);
  if (kMin > kMax) return [0n, 0n];
  let lo = Math.max(kMin, Math.ceil((0.8 * usd) / cu - 1e-9)), hi = Math.min(kMax, Math.floor((1.2 * usd) / cu + 1e-9));
  if (lo > hi) lo = hi = Math.min(kMax, Math.max(kMin, Math.round(usd / cu)));
  let best: { k: number; fine: number; even: boolean; dist: number } | undefined;
  for (let k = lo; k <= hi; k++) {
    const fine = Math.round((k * cu) / fu);
    const c = { k, fine, even: imbalance(k * cu, fine * fu) <= maxImbalance, dist: Math.abs(k * cu - usd) };
    if (!best || (c.even && !best.even) || (c.even === best.even && c.dist < best.dist)) best = c;
  }
  const { k, fine } = best!;
  return longSets ? [BigInt(k), BigInt(fine)] : [BigInt(fine), BigInt(k)];
}

/** The smallest amount per side, from `minUsd` up to `maxUsd`, at which matchedLots stays within `maxImbalance`; null if none. */
export function smallestEvenUsd(long: LegPrice, short: LegPrice, maxImbalance: number, minUsd: number, maxUsd: number): number | null {
  const cu = Math.max(lotUsd(long), lotUsd(short)), fu = Math.min(lotUsd(long), lotUsd(short));
  if (!(cu > 0) || !(fu > 0)) return null;
  for (let k = Math.max(1, Math.ceil(minUsd / cu - 1e-9)); k * cu <= maxUsd + 1e-9; k++) {
    if (imbalance(k * cu, Math.round((k * cu) / fu) * fu) <= maxImbalance) return k * cu;
  }
  return null;
}
