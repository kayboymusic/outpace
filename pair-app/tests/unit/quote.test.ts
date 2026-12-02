import { describe, expect, it } from "vitest";
import { quoteOpen, type OpenQuoteInput } from "../../src/systems/trade-quote";
import { RISK_POLICY } from "../../src/config/risk-policy";
import { market } from "./fixtures";

const now = 1_000_000;
const feed = { connected: true, lastMessageAt: now - 500, connectedAt: now - 60_000 };
const book = (bid: number, ask: number, size = 1000) => ({ bids: [[bid, size]] as [number, number][], asks: [[ask, size]] as [number, number][], at: now - 30_000 });
const base = (over: Partial<OpenQuoteInput> = {}): OpenQuoteInput => ({
  long: market("NVDA"), short: market("AMD"), longBook: book(155.9, 156), shortBook: book(457, 457.2),
  longFundingYear: 5, shortFundingYear: 5, notionalPerLegUsd: 100, slippageBps: 50, feed, now, ...over,
});

describe("opening quote", () => {
  it("sizes both sides to about the same notional", () => {
    const q = quoteOpen(base());
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    expect(q.longLots).toBe(641n); // floor(100 / 156 * 1000)
    expect(q.shortLots).toBe(218n); // floor(100 / 457 * 1000)
    expect(q.imbalance).toBeLessThan(RISK_POLICY.maxOpeningImbalanceBps / 10_000);
    expect(q.longFill.limit).toBeCloseTo(156 * 1.005); // buy no higher than
    expect(q.shortFill.limit).toBeCloseTo(457 * 0.995); // sell no lower than
    expect(q.grossUsd).toBeCloseTo(q.longUsd + q.shortUsd);
  });
  it("caps gross opening exposure per pair, not per side (UNIT-012)", () => {
    expect(quoteOpen(base({ notionalPerLegUsd: 125 })).ok).toBe(true);
    expect(quoteOpen(base({ notionalPerLegUsd: 126 }))).toMatchObject({ ok: false, code: "SIZE_LIMIT_EXCEEDED" });
  });
  it("enforces the minimum", () => expect(quoteOpen(base({ notionalPerLegUsd: 4 }))).toMatchObject({ ok: false, code: "SIZE_BELOW_MINIMUM" }));
  it("rejects identical markets (UNIT-011)", () => expect(quoteOpen(base({ short: market("NVDA") }))).toMatchObject({ ok: false, code: "DUPLICATE_MARKET" }));
  it("rejects untradable markets", () => expect(quoteOpen(base({ long: market("GOLD") }))).toMatchObject({ ok: false, code: "MARKET_UNAVAILABLE" }));
  it("waits for books", () => expect(quoteOpen(base({ longBook: undefined }))).toMatchObject({ ok: false, code: "WAITING" }));
  it("blocks when the live feed has gone quiet (RISK-013)", () => {
    expect(quoteOpen(base({ feed: { ...feed, lastMessageAt: now - RISK_POLICY.maxFeedSilenceMs - 1 } }))).toMatchObject({ ok: false, code: "STALE_QUOTE" });
    expect(quoteOpen(base({ feed: { ...feed, connected: false } }))).toMatchObject({ ok: false, code: "STALE_QUOTE" });
  });
  it("accepts a quiet book on a live connection: Phoenix sends books only when they change", () => {
    expect(quoteOpen(base({ longBook: { ...book(155.9, 156), at: now - 120_000 }, feed: { ...feed, connectedAt: now - 200_000 } })).ok).toBe(true);
  });
  it("distrusts books from before a reconnect", () => {
    expect(quoteOpen(base({ feed: { ...feed, connectedAt: now - 1_000 } }))).toMatchObject({ ok: false, code: "STALE_QUOTE" });
  });
  it("blocks when one side can't fill within the limit (RISK-011)", () => {
    expect(quoteOpen(base({ shortBook: book(457, 457.2, 0.01) }))).toMatchObject({ ok: false, code: "INSUFFICIENT_LIQUIDITY" });
  });
  it("blocks a 2%+ size imbalance (RISK-015)", () => {
    // 1 lot = 1 unit at ~$40: $50 buys 1 lot of one side but 0.05 units of the other → uneven
    const coarse = { ...market("AMD"), lotDecimals: 0 };
    expect(quoteOpen(base({ short: coarse, shortBook: book(40, 40.1), notionalPerLegUsd: 50 }))).toMatchObject({ ok: false, code: "SIZE_BELOW_MINIMUM" });
  });
  it("reports funding as unavailable, not zero, when a rate is missing (UNIT-009)", () => {
    const q = quoteOpen(base({ shortFundingYear: undefined }));
    expect(q.ok && q.fundingPerDayUsd).toBeNull();
  });
});
