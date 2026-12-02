import type { MarketCategory, MarketDefinition } from "../../domain/contracts";
import type { ErrorCode } from "../../domain/errors";
export { fetchMarkets, normalizeMarkets } from "../../infrastructure/phoenix/market-adapter";

/** Lookups by canonical ID, display symbol and category (SYS-03). Symbols are for display and routes only. */
export interface MarketIndexes {
  all: MarketDefinition[];
  byId: Map<string, MarketDefinition>;
  bySymbol: Map<string, MarketDefinition>;
  byCategory: Map<MarketCategory, MarketDefinition[]>;
  tradable: MarketDefinition[];
}

export function buildIndexes(markets: MarketDefinition[]): MarketIndexes {
  const byCategory = new Map<MarketCategory, MarketDefinition[]>();
  for (const m of markets) byCategory.set(m.category, [...(byCategory.get(m.category) ?? []), m]);
  return {
    all: markets,
    byId: new Map(markets.map((m) => [m.id, m])),
    bySymbol: new Map(markets.map((m) => [m.symbol.toUpperCase(), m])),
    byCategory,
    tradable: markets.filter((m) => m.tradable),
  };
}

export type RouteResolution =
  | { ok: true; long: MarketDefinition; short: MarketDefinition }
  | { ok: false; code: Extract<ErrorCode, "DUPLICATE_MARKET" | "UNKNOWN_MARKET" | "MARKET_UNAVAILABLE">; message: string };

/** Resolve `/trade/:long/:short` (MATCH-03). Case-insensitive; identical, unknown or untradable markets are rejected. */
export function resolvePair(idx: MarketIndexes, longSymbol: string, shortSymbol: string): RouteResolution {
  const a = longSymbol.trim().toUpperCase(), b = shortSymbol.trim().toUpperCase();
  if (a === b) return { ok: false, code: "DUPLICATE_MARKET", message: "Choose two different markets." };
  const long = idx.bySymbol.get(a), short = idx.bySymbol.get(b);
  const missing = [!long && a, !short && b].filter(Boolean);
  if (missing.length) return { ok: false, code: "UNKNOWN_MARKET", message: `Phoenix doesn't list ${missing.join(" or ")}.` };
  const blocked = [long!, short!].filter((m) => !m.tradable);
  if (blocked.length) {
    const plural = blocked.length > 1;
    const why = blocked.some((m) => m.isolatedOnly)
      ? `${plural ? "need" : "needs"} a separate isolated account, which this app doesn't support yet`
      : `${plural ? "aren't" : "isn't"} trading right now`;
    return { ok: false, code: "MARKET_UNAVAILABLE", message: `${blocked.map((m) => m.symbol).join(" and ")} ${why}.` };
  }
  return { ok: true, long: long!, short: short! };
}

export const tradePath = (longSymbol: string, shortSymbol: string) => `/trade/${encodeURIComponent(longSymbol)}/${encodeURIComponent(shortSymbol)}`;
