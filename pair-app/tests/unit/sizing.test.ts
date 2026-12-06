import { describe, expect, it } from "vitest";
import * as q from "../../src/systems/trade-quote/sizing";
import type { OrderBook } from "../../src/domain/contracts";

describe("sizing and prices", () => {
  it("rounds down to whole lots (UNIT-005)", () => {
    expect(q.usdToLots(100, 156.06, 3)).toBe(640n);
    expect(q.usdToLots(100, 0.00214, 0)).toBe(46728n);
    expect(q.usdToLots(0, 10, 3)).toBe(0n);
    expect(q.usdToLots(NaN, 10, 3)).toBe(0n);
  });
  it("handles markets whose lot is many units (negative lot decimals, e.g. kBONK)", () => {
    expect(q.usdToLots(100, 0.00214, -2)).toBe(467n); // 46,728 units → 467 lots of 100
    expect(q.lotsToUnits(467n, -2)).toBe(46_700);
  });
  it("matches the finer side to the coarser one, within the size bounds", () => {
    const btc = { price: 46_106, lotDecimals: 4 }, eth = { price: 1443.4, lotDecimals: 3 }; // lots worth $4.61 and $1.44
    expect(q.matchedLots(50, btc, eth)).toEqual([11n, 35n]); // 11 × $4.61 = $50.72; 35 × $1.44 = $50.52
    expect(q.matchedLots(50, eth, btc)).toEqual([35n, 11n]); // either side can be the coarser one
    expect(q.matchedLots(5, btc, eth, { minUsd: 5 })).toEqual([2n, 6n]); // 1 BTC lot is under the $5 minimum, so 2
    expect(q.matchedLots(125, btc, eth, { minUsd: 5, maxUsd: 125 })).toEqual([27n, 86n]); // 27 lots, not 28: stays within $125
    expect(q.matchedLots(0, btc, eth)).toEqual([0n, 0n]);
    expect(q.matchedLots(5, btc, eth, { maxUsd: 4 })).toEqual([0n, 0n]); // one lot is already over the limit
  });
  it("prefers a nearby even size over the nearest uneven one", () => {
    const sol = { price: 61.68, lotDecimals: 2 }, eth = { price: 1443.4, lotDecimals: 3 };
    // $10: 7 ETH lots ($10.10) against 16 SOL lots is 2.3% apart; 6 ETH lots ($8.66) against 14 SOL lots is 0.3%.
    expect(q.matchedLots(10, sol, eth, { maxImbalance: 0.02 })).toEqual([14n, 6n]);
    expect(q.matchedLots(10, sol, eth)).toEqual([16n, 7n]); // without a limit: just the nearest
  });
  it("finds the smallest even amount, or none within the limit", () => {
    const sol = { price: 61.68, lotDecimals: 2 }, eth = { price: 1443.4, lotDecimals: 3 };
    expect(q.smallestEvenUsd(sol, eth, 0.02, 5, 125)).toBeCloseTo(8.66, 2); // 6 ETH lots against 14 SOL lots
    expect(q.smallestEvenUsd({ price: 100, lotDecimals: 0 }, { price: 70, lotDecimals: 0 }, 0.02, 5, 125)).toBeNull();
  });
  it("limits in the safe direction", () => {
    expect(q.limitPrice(100, "buy", 0.01)).toBeCloseTo(101);
    expect(q.limitPrice(100, "sell", 0.01)).toBeCloseTo(99);
  });
  it("never uses scientific notation", () => {
    for (const p of [1e-7, 0.00214, 1.08684, 156.06, 98000]) expect(q.priceText(p)).not.toMatch(/e/);
    expect(Number(q.priceText(0.00214))).toBeCloseTo(0.00214, 8);
    expect(() => q.priceText(0)).toThrow();
  });
});

describe("order book", () => {
  const book: OrderBook = { asks: [[100, 1], [100.4, 1], [102, 50]], bids: [[99.9, 1], [99.5, 1], [90, 50]] };
  it("averages across levels", () => {
    const f = q.estimateFill(book, "buy", 2, 0.005);
    expect(f.ok && f.avg).toBeCloseTo(100.2);
  });
  it("refuses size that is only available beyond the limit", () => {
    expect(q.estimateFill(book, "buy", 3, 0.005)).toEqual({ ok: false, reason: "depth" });
    expect(q.estimateFill(book, "sell", 3, 0.005)).toEqual({ ok: false, reason: "depth" });
  });
  it("handles an empty book", () => expect(q.estimateFill({ asks: [], bids: [] }, "buy", 1, 0.01).ok).toBe(false));
});
