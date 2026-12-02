import { describe, expect, it } from "vitest";
import { closeLegs, overlapping, pairState, type LegState as PairState } from "../../src/systems/portfolio";
import { expectedChanges, matchesExpected } from "../../src/systems/simulation";
import { fundingPerDay, pairPnlUsd } from "../../src/systems/pair-analytics";
import { pair, pos } from "./helpers";

describe("pair state follows the chain", () => {
  it.each([
    [{ "39": 100n, "45": -40n }, "paired"], [{ "39": 100n }, "long-only"], [{ "45": -40n }, "short-only"], [{}, "closed"],
    [{ "39": 60n, "45": -40n }, "changed"], [{ "39": 150n, "45": -40n }, "changed"], [{ "39": -100n, "45": -40n }, "changed"], [{ "39": -5n }, "changed"],
  ] as [Record<string, bigint>, PairState][])("%o -> %s", (p, s) => expect(pairState(pair(), pos(p))).toBe(s));
});

describe("closing (INV-04: closing can't reverse exposure)", () => {
  const lots = (p: Record<string, bigint>) => closeLegs(pair(), pos(p)).map((l) => [l.symbol, l.side, l.lots]);
  it("closes both sides", () => expect(lots({ "39": 100n, "45": -40n })).toEqual([["NVDA", "sell", 100n], ["AMD", "buy", 40n]]));
  it("closes only what we opened", () => expect(lots({ "39": 500n, "45": -90n })).toEqual([["NVDA", "sell", 100n], ["AMD", "buy", 40n]]));
  it("closes only what is left", () => expect(lots({ "39": 30n, "45": -40n })).toEqual([["NVDA", "sell", 30n], ["AMD", "buy", 40n]]));
  it("skips a missing side", () => expect(lots({ "45": -40n })).toEqual([["AMD", "buy", 40n]]));
  it("never touches a position facing the other way", () => expect(lots({ "39": -100n, "45": 40n })).toEqual([]));
});

describe("safety checks", () => {
  it("spots existing positions", () => expect(overlapping(["39", "45"], pos({ "45": 1n }))).toEqual(["45"]));
  it("accepts only the exact expected result", () => {
    const before = pos({ "1": 5n }), change = pos({ "39": 100n, "45": -40n });
    expect(matchesExpected(before, pos({ "1": 5n, "39": 100n, "45": -40n }), change)).toBe(true);
    expect(matchesExpected(before, pos({ "1": 5n, "39": 100n }), change)).toBe(false); // one-sided
    expect(matchesExpected(before, pos({ "39": 100n, "45": -40n }), change)).toBe(false); // unrelated position changed
  });
  it("derives expected changes from orders", () => {
    const c = expectedChanges([
      { symbol: "NVDA", assetId: "39", side: "buy", lots: 100n, limitPrice: 1, reduceOnly: false },
      { symbol: "AMD", assetId: "45", side: "sell", lots: 40n, limitPrice: 1, reduceOnly: false },
    ]);
    expect([...c]).toEqual([["39", 100n], ["45", -40n]]);
  });
  it("gets the funding direction right (UNIT-008)", () => {
    expect(fundingPerDay(100, 100, 36.5, 0)).toBeCloseTo(0.1); // long pays
    expect(fundingPerDay(100, 100, 0, 36.5)).toBeCloseTo(-0.1); // short receives
  });
  it("computes signed combined P&L (UNIT-007)", () => {
    // long 0.1 NVDA from 155 → 165 = +1; short 0.04 AMD from 457 → 467 = −0.4
    expect(pairPnlUsd(pair(), 165, 467)).toBeCloseTo(0.6);
    expect(pairPnlUsd(pair(), undefined, 467)).toBeNull(); // missing price is unavailable, not zero
  });
});
