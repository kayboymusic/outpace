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
