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
    expect(q.shortLots).toBe(219n); // AMD's lot is worth more, so it sets the size: round(100 / 457 * 1000)
    expect(q.longLots).toBe(642n); // NVDA matches AMD's $100.08: round(100.083 / 0.156)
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
  it("says plainly when one side of a book is empty, instead of waiting forever", () => {
    const noSellers = { ...book(155.9, 156), asks: [] as [number, number][] };
    expect(quoteOpen(base({ longBook: noSellers }))).toMatchObject({ ok: false, code: "INSUFFICIENT_LIQUIDITY",
      message: expect.stringMatching(/^Nobody is selling NVDA .* outside US market hours/) });
    const noBuyers = { ...book(457, 457.2), bids: [] as [number, number][] };
    expect(quoteOpen(base({ shortBook: noBuyers }))).toMatchObject({ ok: false, code: "INSUFFICIENT_LIQUIDITY", message: expect.stringMatching(/^Nobody is buying AMD/) });
  });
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
  it("blocks a 2%+ size imbalance and names the smallest even amount (RISK-015)", () => {
    // Whole units only: $60 lots against $40 lots. At $50, 1 × $60 against 2 × $40 is 25% apart; at $120 they match.
    const long = { ...market("NVDA"), lotDecimals: 0 }, short = { ...market("AMD"), lotDecimals: 0 };
    expect(quoteOpen(base({ long, short, longBook: book(59.9, 60), shortBook: book(40, 40.1), notionalPerLegUsd: 50 })))
      .toMatchObject({ ok: false, code: "SIZE_BELOW_MINIMUM", message: expect.stringContaining("Try $120 or more") });
  });
  it("matches small pairs whose lots differ in value instead of rounding each side down (SOL/ETH at $10)", () => {
    const q = quoteOpen(base({ long: { ...market("SOL"), lotDecimals: 2 }, short: { ...market("ETH"), lotDecimals: 3 },
      longBook: book(61.6, 61.68), shortBook: book(1443.4, 1443.6), notionalPerLegUsd: 10 }));
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    expect(q.shortLots).toBe(6n); // 6 × $1.4434 = $8.66 (7 lots, $10.10, would be 2.3% off the SOL side)
    expect(q.longLots).toBe(14n); // 14 × $0.6168 = $8.64
    expect(q.imbalance).toBeLessThan(0.02);
  });
  it("suggests a larger amount when $5 can't be matched (SOL/ETH)", () => {
    expect(quoteOpen(base({ long: { ...market("SOL"), lotDecimals: 2 }, short: { ...market("ETH"), lotDecimals: 3 },
      longBook: book(61.6, 61.68), shortBook: book(1443.4, 1443.6), notionalPerLegUsd: 5 })))
      .toMatchObject({ ok: false, code: "SIZE_BELOW_MINIMUM", message: expect.stringContaining("Try $9 or more") });
  });
  it("reports funding as unavailable, not zero, when a rate is missing (UNIT-009)", () => {
    const q = quoteOpen(base({ shortFundingYear: undefined }));
    expect(q.ok && q.fundingPerDayUsd).toBeNull();
  });
});
