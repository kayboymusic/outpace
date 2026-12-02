import type { PairRecord } from "../domain/contracts";
import type { HistoryRange } from "../systems/market-data";
import { usePairHistory } from "./usePairHistory";

/** History range covering a pair's whole life: 15-minute prices for a day, hourly for a week, 4-hourly beyond. */
export function rangeFor(openedAt: number, now = Date.now()): HistoryRange {
  const age = now - openedAt;
  return age <= 86_400_000 ? "1D" : age <= 7 * 86_400_000 ? "7D" : "30D";
}

/** The gap since the pair was opened (PORT-04), from the first shared price at or after opening. */
export function usePairSinceOpen(pair: PairRecord) {
  const range = rangeFor(pair.openedAt);
  const h = usePairHistory(pair.long.symbol, pair.short.symbol, range);
  if (h.status !== "ready" || !h.points) return h;
  const since = h.points.filter((p) => p.timestamp >= pair.openedAt);
  if (since.length < 2) return { status: "ready" as const, points: null };
  const base = since[0];
  // Rebase to the first observation after opening, so the chart starts at zero when the pair was opened.
  const l0 = 1 + base.longReturnPct / 100, s0 = 1 + base.shortReturnPct / 100;
  return {
    status: "ready" as const,
    points: since.map((p) => {
      const longReturnPct = ((1 + p.longReturnPct / 100) / l0 - 1) * 100, shortReturnPct = ((1 + p.shortReturnPct / 100) / s0 - 1) * 100;
      return { timestamp: p.timestamp, longReturnPct, shortReturnPct, gapPercentagePoints: longReturnPct - shortReturnPct };
    }),
  };
}
