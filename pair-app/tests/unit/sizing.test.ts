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
