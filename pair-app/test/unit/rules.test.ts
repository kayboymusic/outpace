import { describe, expect, it } from "vitest";
import * as r from "../../src/lib/rules";
import { handleRpc } from "../../server/rpcProxy";

const pair: r.Pair = { id: "1", wallet: "w", openedAt: 0, signature: "s",
  long: { symbol: "NVDA", assetId: "39", lots: "100", entry: 155, lotDecimals: 3 },
  short: { symbol: "AMD", assetId: "45", lots: "40", entry: 457, lotDecimals: 3 } };
const pos = (o: Record<string, bigint>) => new Map(Object.entries(o));

describe("sizing and prices", () => {
  it("rounds down to whole lots", () => {
    expect(r.usdToLots(100, 156.06, 3)).toBe(640n);
    expect(r.usdToLots(100, 0.00214, 0)).toBe(46728n);
    expect(r.usdToLots(0, 10, 3)).toBe(0n);
    expect(r.usdToLots(NaN, 10, 3)).toBe(0n);
  });
  it("limits in the safe direction", () => {
    expect(r.limitPrice(100, "buy", 0.01)).toBeCloseTo(101);
    expect(r.limitPrice(100, "sell", 0.01)).toBeCloseTo(99);
  });
  it("never uses scientific notation", () => {
    for (const p of [1e-7, 0.00214, 1.08684, 156.06, 98000]) expect(r.priceText(p)).not.toMatch(/e/);
    expect(Number(r.priceText(0.00214))).toBeCloseTo(0.00214, 8);
    expect(() => r.priceText(0)).toThrow();
  });
});

describe("order book", () => {
  const book: r.Book = { asks: [[100, 1], [100.4, 1], [102, 50]], bids: [[99.9, 1], [99.5, 1], [90, 50]] };
  it("averages across levels", () => {
    const f = r.estimateFill(book, "buy", 2, 0.005);
    expect(f.ok && f.avg).toBeCloseTo(100.2);
  });
  it("refuses size that is only available beyond the limit", () => {
    expect(r.estimateFill(book, "buy", 3, 0.005)).toEqual({ ok: false, reason: "depth" });
    expect(r.estimateFill(book, "sell", 3, 0.005)).toEqual({ ok: false, reason: "depth" });
  });
  it("handles an empty book", () => expect(r.estimateFill({ asks: [], bids: [] }, "buy", 1, 0.01).ok).toBe(false));
});

describe("pair state follows the chain", () => {
  it.each([
    [{ "39": 100n, "45": -40n }, "paired"], [{ "39": 100n }, "long-only"], [{ "45": -40n }, "short-only"], [{}, "closed"],
    [{ "39": 60n, "45": -40n }, "changed"], [{ "39": 150n, "45": -40n }, "changed"], [{ "39": -100n, "45": -40n }, "changed"], [{ "39": -5n }, "changed"],
  ] as [Record<string, bigint>, r.PairState][])("%o -> %s", (p, s) => expect(r.pairState(pair, pos(p))).toBe(s));
});

describe("closing", () => {
  const lots = (p: Record<string, bigint>) => r.closeLegs(pair, pos(p)).map((l) => [l.symbol, l.dir, l.lots]);
  it("closes both sides", () => expect(lots({ "39": 100n, "45": -40n })).toEqual([["NVDA", "sell", 100n], ["AMD", "buy", 40n]]));
  it("closes only what we opened", () => expect(lots({ "39": 500n, "45": -90n })).toEqual([["NVDA", "sell", 100n], ["AMD", "buy", 40n]]));
  it("closes only what is left", () => expect(lots({ "39": 30n, "45": -40n })).toEqual([["NVDA", "sell", 30n], ["AMD", "buy", 40n]]));
  it("skips a missing side", () => expect(lots({ "45": -40n })).toEqual([["AMD", "buy", 40n]]));
  it("never touches a position facing the other way", () => expect(lots({ "39": -100n, "45": 40n })).toEqual([]));
});

describe("safety checks", () => {
  it("spots existing positions", () => expect(r.overlapping(["39", "45"], pos({ "45": 1n }))).toEqual(["45"]));
  it("accepts only the exact expected result", () => {
    const before = pos({ "1": 5n }), change = pos({ "39": 100n, "45": -40n });
    expect(r.matchesExpected(before, pos({ "1": 5n, "39": 100n, "45": -40n }), change)).toBe(true);
    expect(r.matchesExpected(before, pos({ "1": 5n, "39": 100n }), change)).toBe(false); // one-sided
    expect(r.matchesExpected(before, pos({ "39": 100n, "45": -40n }), change)).toBe(false); // unrelated position changed
  });
  it("gets the funding direction right", () => {
    expect(r.fundingPerDay(100, 100, 36.5, 0)).toBeCloseTo(0.1); // long pays
    expect(r.fundingPerDay(100, 100, 0, 36.5)).toBeCloseTo(-0.1); // short receives
  });
});

describe("rpc proxy", () => {
  const call = (b: unknown, f: typeof fetch = (async () => new Response("{}")) as typeof fetch) => handleRpc(typeof b === "string" ? b : JSON.stringify(b), "https://rpc.example/?api-key=SECRET", f);
  it("allows needed calls", async () => expect((await call({ method: "getBlockHeight" })).status).toBe(200));
  it("blocks everything else", async () => {
    expect((await call({ method: "getProgramAccounts" })).status).toBe(403);
    expect((await call([{ method: "getBlockHeight" }])).status).toBe(400);
    expect((await call("nope")).status).toBe(400);
    expect((await call("x".repeat(20_001))).status).toBe(413);
  });
  it("never leaks the RPC key in errors", async () => {
    const r = await call({ method: "getBlockHeight" }, (async () => { throw new Error("https://rpc.example/?api-key=SECRET failed"); }) as typeof fetch);
    expect(r.status).toBe(502);
    expect(r.body).not.toContain("SECRET");
  });
});

import { niceTicks } from "../../src/components/GapChart";
describe("chart gridlines", () => {
  it.each([[-3.1, 11.9], [0, 0.37], [-42, -0.5], [2.7, 11.5], [-0.001, 0.002]])("cover %f to %f", (lo, hi) => {
    const t = niceTicks(lo, hi);
    expect(t[0]).toBeLessThanOrEqual(lo);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(hi);
    expect(t.length).toBeLessThan(9);
  });
});
