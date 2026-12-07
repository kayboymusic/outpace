import { describe, expect, it } from "vitest";
import { normalizeMarkets } from "../../src/infrastructure/phoenix/market-adapter";
import { resolvePair, tradePath } from "../../src/systems/market-registry";
import { resolveMatchups } from "../../src/systems/discovery";
import { CURATED_PAIRS } from "../../src/config/curated-pairs";
import { indexes, market, markets, rawMarkets } from "./fixtures";

describe("market registry (INT-001)", () => {
  it("normalizes every Phoenix market", () => {
    expect(markets).toHaveLength(115);
    expect(market("NVDA")).toMatchObject({ id: "39", category: "equity", tradable: true, isolatedOnly: false });
    expect(market("SPY").category).toBe("index");
    expect(market("EURUSD").category).toBe("forex");
    expect(market("GOLD")).toMatchObject({ category: "commodity", isolatedOnly: true, tradable: false });
  });
  it("uses canonical IDs, not symbols, for lookups", () => {
    expect(indexes.byId.get("39")?.symbol).toBe("NVDA");
    expect(indexes.tradable.every((m) => m.tradable)).toBe(true);
  });
  it("rejects a malformed provider response (INT-004)", () => {
    expect(() => normalizeMarkets({ markets: [{ symbol: "X" }] })).toThrow();
    expect(() => normalizeMarkets([{ ...rawMarkets[0], takerFee: 5 }])).toThrow(); // a 500% fee is not data, it's an error
    expect(() => normalizeMarkets("nope")).toThrow();
  });
  it("keeps market logos only from Phoenix's CDN over HTTPS", () => {
    const logo = (logoUri: string) => normalizeMarkets([{ ...rawMarkets[0], metadata: { ...rawMarkets[0].metadata, logoUri } }])[0].logoUri;
    expect(logo("https://phoenixcdn.trade/logos/NVDA/abc.svg")).toBe("https://phoenixcdn.trade/logos/NVDA/abc.svg");
    expect(logo("http://phoenixcdn.trade/logos/NVDA/abc.svg")).toBeNull();
    expect(logo("https://phoenixcdn.trade.example.com/x.svg")).toBeNull();
    expect(logo("javascript:alert(1)")).toBeNull();
    expect(normalizeMarkets([{ ...rawMarkets[0], metadata: { ...rawMarkets[0].metadata, logoUri: undefined } }])[0].logoUri).toBeNull();
  });
});

describe("trade routes (MATCH-03, UNIT-011)", () => {
  it("accepts two tradable markets, any letter case", () => {
    const r = resolvePair(indexes, "nvda", "AMD");
    expect(r.ok && [r.long.symbol, r.short.symbol]).toEqual(["NVDA", "AMD"]);
  });
  it("rejects identical markets", () => expect(resolvePair(indexes, "NVDA", "nvda")).toMatchObject({ ok: false, code: "DUPLICATE_MARKET" }));
  it("rejects unknown markets", () => expect(resolvePair(indexes, "NVDA", "NOPE")).toMatchObject({ ok: false, code: "UNKNOWN_MARKET" }));
  it("rejects isolated-only markets with the reason", () => {
    const r = resolvePair(indexes, "GOLD", "BTC");
    expect(r).toMatchObject({ ok: false, code: "MARKET_UNAVAILABLE" });
    expect(!r.ok && r.message).toMatch(/isolated/);
  });
  it("builds ordered paths", () => expect(tradePath("NVDA", "AMD")).toBe("/trade/NVDA/AMD"));
});

describe("curated matchups (DISC-01, DISC-02, DISC-05)", () => {
  const groups = resolveMatchups(CURATED_PAIRS, indexes);
  const all = groups.flatMap((g) => g.matchups);
  it("resolves 8–12 tradable pairs", () => {
    const tradable = all.filter((m) => m.available).length;
    expect(tradable).toBeGreaterThanOrEqual(8);
    expect(tradable).toBeLessThanOrEqual(12);
  });
  it("lists every curated symbol in the Phoenix registry", () => {
    for (const p of CURATED_PAIRS) for (const s of [p.longSymbol, p.shortSymbol]) expect(indexes.bySymbol.has(s), s).toBe(true);
  });
  it("shows untradable pairs with a reason instead of hiding them silently", () => {
    const gold = all.find((m) => m.pair.id === "gold-wtioil")!;
    expect(gold.available).toBe(false);
    expect(!gold.available && gold.reason).toMatch(/isolated/);
  });
  it("groups by theme in editorial order", () => {
    expect(groups.map((g) => g.theme)).toEqual(["AI and chips", "Big tech", "Crypto", "Stocks vs crypto", "Safe havens"]);
  });
  it("has unique ids and slugs", () => {
    expect(new Set(CURATED_PAIRS.map((p) => p.id)).size).toBe(CURATED_PAIRS.length);
    expect(new Set(CURATED_PAIRS.map((p) => p.slug)).size).toBe(CURATED_PAIRS.length);
  });
});
