import type { CuratedPair, MarketDefinition } from "../../domain/contracts";
import { resolvePair, type MarketIndexes } from "../market-registry";

/** A curated pair resolved against live markets (SYS-05). Charts and 24h gaps are added in the discovery milestone. */
export type MatchupView =
  | { pair: CuratedPair; available: true; long: MarketDefinition; short: MarketDefinition }
  | { pair: CuratedPair; available: false; reason: string };

export interface MatchupGroup { theme: string; matchups: MatchupView[] }

/** Group enabled curated pairs by theme, in editorial order. Never computes all market combinations. */
export function resolveMatchups(pairs: CuratedPair[], idx: MarketIndexes): MatchupGroup[] {
  const groups = new Map<string, MatchupView[]>();
  for (const pair of [...pairs].filter((p) => p.enabled).sort((a, b) => a.displayOrder - b.displayOrder)) {
    const r = resolvePair(idx, pair.longSymbol, pair.shortSymbol);
    const view: MatchupView = r.ok ? { pair, available: true, long: r.long, short: r.short } : { pair, available: false, reason: r.message };
    groups.set(pair.theme, [...(groups.get(pair.theme) ?? []), view]);
  }
  return [...groups].map(([theme, matchups]) => ({ theme, matchups }));
}

export interface MatchupFilter { theme?: string | null; query?: string | null }

/** Theme filter (DISC-06) and search by symbol or name (P1). Searching never fetches anything new. */
export function filterMatchups(groups: MatchupGroup[], f: MatchupFilter): MatchupGroup[] {
  const q = (f.query ?? "").trim().toLowerCase();
  const matches = (v: MatchupView) => {
    if (!q) return true;
    const p = v.pair;
    const names = v.available ? [v.long.displayName, v.short.displayName] : [];
    return [p.longSymbol, p.shortSymbol, p.title, p.description, ...names].some((s) => s.toLowerCase().includes(q));
  };
  return groups
    .filter((g) => !f.theme || g.theme === f.theme)
    .map((g) => ({ ...g, matchups: g.matchups.filter(matches) }))
    .filter((g) => g.matchups.length > 0);
}

