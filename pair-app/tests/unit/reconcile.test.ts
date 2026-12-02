import { describe, expect, it } from "vitest";
import { newlyClosed, reconcilePairs, summarize, untrackedPositions, valuePair } from "../../src/systems/portfolio";
import { rangeFor } from "../../src/hooks/usePairSinceOpen";
import type { PendingExecution } from "../../src/domain/contracts";
import { pair, pos } from "./helpers";

const p1 = pair(); // long 100 lots NVDA (39) @155, short 40 lots AMD (45) @457, lotDecimals 3
const status = (positions: Record<string, bigint> | undefined, pairs = [p1], pending: PendingExecution | null = null) =>
  reconcilePairs(pairs, positions ? pos(positions) : undefined, pending).map((r) => r.status);

describe("pair status (spec §5.5, PORT-05)", () => {
  it("open when both expected legs are present", () => expect(status({ "39": 100n, "45": -40n })).toEqual(["open"]));
  it("unhedged when only one leg remains", () => {
    expect(status({ "39": 100n })).toEqual(["unhedged"]);
    expect(reconcilePairs([p1], pos({ "45": -40n }), null)[0].reason).toMatch(/Only AMD is still open/);
  });
  it("imbalanced when a quantity or direction changed outside the app", () => {
    expect(status({ "39": 150n, "45": -40n })).toEqual(["imbalanced"]);
    expect(reconcilePairs([p1], pos({ "39": -100n, "45": -40n }), null)[0].reason).toMatch(/points the other way/);
  });
  it("closed vs externally closed depends on whether Outpace closed it", () => {
    expect(status({})).toEqual(["externally_closed"]);
    expect(status({}, [pair({ closingSignatures: ["c1"] })])).toEqual(["closed"]);
  });
  it("unverified when positions can't be read: nothing is assumed (INV-05)", () => {
    const [r] = reconcilePairs([p1], undefined, null);
    expect(r).toMatchObject({ status: "unverified", closable: [] });
  });
  it("pending close while its transaction is unresolved", () => {
    const pending = { schemaVersion: 1, kind: "close", signature: "s", lastValidBlockHeight: 1, pair: p1, sentAt: 0 } as PendingExecution;
    expect(status({ "39": 100n, "45": -40n }, [p1], pending)).toEqual(["pending_close"]);
  });
  it("flags two pairs sharing a market instead of counting the position twice (INV-06)", () => {
    const p2 = pair({ id: "2", openedAt: 10, short: { symbol: "MSFT", assetId: "50", lots: "20", entry: 400, lotDecimals: 3 } });
    const r = reconcilePairs([p1, p2], pos({ "39": 200n, "45": -40n, "50": -20n }), null);
    expect(r.find((x) => x.pair.id === "2")).toMatchObject({ status: "imbalanced", closable: [] });
  });
});

describe("positions opened elsewhere (PORT-09)", () => {
  it("are listed separately, never assigned to a pair", () => {
    const positions = pos({ "39": 100n, "45": -40n, "7": 5n, "8": -2n });
    const r = reconcilePairs([p1], positions, null);
    expect(untrackedPositions(r, positions).map((u) => u.assetId)).toEqual(["7", "8"]);
  });
  it("never attributes a later position to a pair that was already closed", () => {
    const positions = pos({ "39": 5n }); // NVDA opened elsewhere after the pair was closed
    const r = reconcilePairs([pair({ closingSignatures: ["c"], closedAt: 1, closedBy: "outpace" })], positions, null);
    expect(r[0]).toMatchObject({ status: "closed", closable: [] }); // nothing Outpace could close by mistake
    expect(untrackedPositions(r, positions).map((u) => u.assetId)).toEqual(["39"]);
  });
  it("records a pair as closed the first time it's seen flat", () => {
    const r = reconcilePairs([p1, pair({ id: "2", closingSignatures: ["c"] })], pos({}), null);
    expect(newlyClosed(r, 99)).toEqual([{ id: "1", closedAt: 99, closedBy: "external" }, { id: "2", closedAt: 99, closedBy: "outpace" }]);
    expect(newlyClosed(reconcilePairs([pair({ closedAt: 5 })], pos({}), null), 99)).toEqual([]);
  });
});

describe("valuation and summary (PORT-02, PORT-03, §9.3)", () => {
  const r = reconcilePairs([p1], pos({ "39": 100n, "45": -40n }), null)[0];
  it("values each leg and combines P&L with the right signs", () => {
    const v = valuePair(r, { NVDA: 165, AMD: 467 });
    expect(v.legs.map((l) => [l.side, l.units])).toEqual([["long", 0.1], ["short", 0.04]]);
    expect(v.pnlUsd).toBeCloseTo(0.1 * 10 - 0.04 * 10); // long +$1, short −$0.40
    expect(v.grossUsd).toBeCloseTo(16.5 + 18.68);
    expect(v.netUsd).toBeCloseTo(16.5 - 18.68);
  });
  it("prefers Phoenix's actual entry price when it covers exactly this position", () => {
    const v = valuePair(r, { NVDA: 165, AMD: 457 }, new Map([["NVDA", { lots: 100n, entryPriceUsd: 160 }]]));
    expect(v.legs[0].entry).toBe(160);
    const other = valuePair(r, { NVDA: 165, AMD: 457 }, new Map([["NVDA", { lots: 300n, entryPriceUsd: 160 }]]));
    expect(other.legs[0].entry).toBe(155); // Phoenix's average covers more than this pair: keep the pair's own entry
  });
  it("reports totals as unavailable, not zero, when a price is missing", () => {
    const v = valuePair(r, { NVDA: 165 });
    expect(v.pnlUsd).toBeNull();
    const s = summarize([r], new Map([[p1.id, v]]), []);
    expect(s.grossExposureUsd).toBeNull();
    expect(s.openPairCount).toBe(1);
  });
  it("counts states and untracked positions", () => {
    const rs = reconcilePairs([p1, pair({ id: "x", long: { ...p1.long, assetId: "60", symbol: "SOL" }, short: { ...p1.short, assetId: "61", symbol: "ETH" } })], pos({ "39": 100n, "45": -40n, "60": 100n, "9": 1n }), null);
    const vals = new Map(rs.map((x) => [x.pair.id, valuePair(x, { NVDA: 1, AMD: 1, SOL: 1, ETH: 1 })]));
    const s = summarize(rs, vals, untrackedPositions(rs, pos({ "39": 100n, "45": -40n, "60": 100n, "9": 1n })));
    expect(s).toMatchObject({ openPairCount: 1, unhedgedPairCount: 1, untrackedPositionCount: 1 });
  });
});

describe("since-open chart range (PORT-04)", () => {
  it("picks the finest range that covers the pair's life", () => {
    const now = 100 * 86_400_000;
    expect(rangeFor(now - 3_600_000, now)).toBe("1D");
    expect(rangeFor(now - 3 * 86_400_000, now)).toBe("7D");
    expect(rangeFor(now - 20 * 86_400_000, now)).toBe("30D");
  });
});
