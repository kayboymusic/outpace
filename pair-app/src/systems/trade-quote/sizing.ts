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
