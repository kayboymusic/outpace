import { describe, expect, it } from "vitest";
import { filterMatchups, resolveMatchups } from "../../src/systems/discovery";
import { summarizeGap, toGapPoints, alignSeries } from "../../src/systems/pair-analytics";
import { CURATED_PAIRS } from "../../src/config/curated-pairs";
import { createLimiter } from "../../src/shared/limit";
import { gapPoints, signedPct } from "../../src/shared/format";
import { indexes } from "./fixtures";

const groups = resolveMatchups(CURATED_PAIRS, indexes);
const ids = (g: ReturnType<typeof filterMatchups>) => g.flatMap((x) => x.matchups.map((m) => m.pair.id));

describe("matchup filters (DISC-06)", () => {
  it("shows everything with no filter", () => expect(ids(filterMatchups(groups, {}))).toHaveLength(CURATED_PAIRS.length));
  it("filters by theme", () => expect(ids(filterMatchups(groups, { theme: "Crypto" }))).toEqual(["sol-eth", "btc-eth"]));
  it("searches symbols, titles and market names, ignoring case", () => {
    expect(ids(filterMatchups(groups, { query: "btc" }))).toEqual(["btc-eth", "spy-btc", "nvda-btc", "mstr-btc", "gold-btc"]);
    expect(ids(filterMatchups(groups, { query: "nvidia" }))).toEqual(["nvda-amd", "tsla-nvda", "nvda-btc"]);
  });
  it("combines theme and search, and drops empty themes", () => {
    const r = filterMatchups(groups, { theme: "Big tech", query: "apple" });
    expect(r.map((g) => g.theme)).toEqual(["Big tech"]);
    expect(ids(r)).toEqual(["aapl-msft"]);
    expect(filterMatchups(groups, { query: "zzz" })).toEqual([]);
  });
});

describe("gap summary (DISC-03)", () => {
  const pts = (l: number[], s: number[]) => toGapPoints(alignSeries(l.map((p, i) => ({ timestamp: i, price: p })), s.map((p, i) => ({ timestamp: i, price: p }))));
  it("names the leader and the gap", () => {
    expect(summarizeGap(pts([100, 103], [100, 101]))).toMatchObject({ leader: "long", gapPercentagePoints: expect.closeTo(2, 6) });
    expect(summarizeGap(pts([100, 99], [100, 102]))?.leader).toBe("short");
    expect(summarizeGap(pts([100, 101], [100, 101]))?.leader).toBe("level");
  });
  it("is unavailable without history", () => expect(summarizeGap(null)).toBeNull());
  it("formats signs and units for people", () => {
    expect(signedPct(-0.48)).toBe("−0.48%");
    expect(signedPct(12.34)).toBe("+12.3%");
    expect(gapPoints(-2.5)).toBe("2.50 points");
    expect(gapPoints(1)).toBe("1.00 point");
  });
});

describe("request limiter", () => {
  it("never runs more than the limit at once, and runs everything", async () => {
    const run = createLimiter(3);
    let active = 0, peak = 0;
    const task = async (i: number) => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return i; };
    const out = await Promise.all(Array.from({ length: 12 }, (_, i) => run(() => task(i))));
    expect(peak).toBe(3);
    expect(out).toEqual(Array.from({ length: 12 }, (_, i) => i));
  });
  it("releases its slot when a task fails", async () => {
    const run = createLimiter(1);
    await expect(run(async () => { throw new Error("x"); })).rejects.toThrow("x");
    await expect(run(async () => "ok")).resolves.toBe("ok");
  });
});
