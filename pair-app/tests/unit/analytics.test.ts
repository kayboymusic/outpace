import { describe, expect, it } from "vitest";
import { alignSeries, toGapPoints } from "../../src/systems/pair-analytics";
import { niceTicks } from "../../src/shared/chart-scale";

const series = (prices: number[], start = 0) => prices.map((price, i) => ({ timestamp: start + i * 1000, price }));
const lastGap = (l: number[], s: number[]) => toGapPoints(alignSeries(series(l), series(s)))!.at(-1)!;

describe("relative performance gap (§9.1)", () => {
  it("starts both series at zero (UNIT-001)", () => {
    const p = toGapPoints(alignSeries(series([100, 110]), series([50, 51])))!;
    expect(p[0]).toMatchObject({ longReturnPct: 0, shortReturnPct: 0, gapPercentagePoints: 0 });
  });
  it("long rises faster → positive gap (UNIT-002)", () => expect(lastGap([100, 106], [100, 103]).gapPercentagePoints).toBeCloseTo(3));
  it("both fall, long less → positive gap (UNIT-003)", () => expect(lastGap([100, 97], [100, 93]).gapPercentagePoints).toBeCloseTo(4));
  it("short outperforms → negative gap (UNIT-004)", () => expect(lastGap([100, 104], [100, 107]).gapPercentagePoints).toBeCloseTo(-3));
  it("aligns on shared timestamps without forward-filling (UNIT-010)", () => {
    const a = alignSeries(series([1, 2, 3, 4]), [{ timestamp: 1000, price: 9 }, { timestamp: 3000, price: 8 }, { timestamp: 9000, price: 7 }]);
    expect(a.map((x) => x.timestamp)).toEqual([1000, 3000]);
  });
  it("returns unavailable, not zero, without enough shared history", () => {
    expect(toGapPoints(alignSeries(series([1, 2]), series([1, 2], 50_000)))).toBeNull();
    expect(toGapPoints([])).toBeNull();
  });
  it("drops invalid baselines", () => expect(toGapPoints(alignSeries(series([0, 2]), series([1, 2])))).toBeNull());
});

describe("chart gridlines", () => {
  it.each([[-3.1, 11.9], [0, 0.37], [-42, -0.5], [2.7, 11.5], [-0.001, 0.002]])("cover %f to %f", (lo, hi) => {
    const t = niceTicks(lo, hi);
    expect(t[0]).toBeLessThanOrEqual(lo);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(hi);
    expect(t.length).toBeLessThan(9);
  });
});
