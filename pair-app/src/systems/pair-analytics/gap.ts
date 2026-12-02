import type { AlignedObservation, GapPoint, PriceObservation } from "../../domain/contracts";

/** Join two price series on identical timestamps. Nothing is forward-filled (spec §9.1). */
export function alignSeries(long: PriceObservation[], short: PriceObservation[]): AlignedObservation[] {
  const byTime = new Map(short.map((o) => [o.timestamp, o.price]));
  return long
    .filter((o) => byTime.has(o.timestamp) && o.price > 0 && byTime.get(o.timestamp)! > 0)
    .map((o) => ({ timestamp: o.timestamp, longPrice: o.price, shortPrice: byTime.get(o.timestamp)! }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

/** % change of each market from the first shared observation, and the gap between them in percentage points. */
export function toGapPoints(aligned: AlignedObservation[]): GapPoint[] | null {
  if (aligned.length < 2) return null; // insufficient shared history: show unavailable, never zero
  const { longPrice: l0, shortPrice: s0 } = aligned[0];
  if (!(l0 > 0) || !(s0 > 0)) return null;
  return aligned.map((o) => {
    const longReturnPct = (o.longPrice / l0 - 1) * 100, shortReturnPct = (o.shortPrice / s0 - 1) * 100;
    return { timestamp: o.timestamp, longReturnPct, shortReturnPct, gapPercentagePoints: longReturnPct - shortReturnPct };
  });
}

export interface GapSummary {
  longReturnPct: number; shortReturnPct: number; gapPercentagePoints: number;
  /** Which side is ahead at the end of the range; "level" when the gap rounds to zero. */
  leader: "long" | "short" | "level";
  from: number; to: number;
}

/** The headline numbers for a card or caption: each market's change and the gap at the end of the range. */
export function summarizeGap(points: GapPoint[] | null, levelWithinPp = 0.005): GapSummary | null {
  if (!points || points.length < 2) return null;
  const last = points[points.length - 1];
  const g = last.gapPercentagePoints;
  return {
    longReturnPct: last.longReturnPct, shortReturnPct: last.shortReturnPct, gapPercentagePoints: g,
    leader: Math.abs(g) < levelWithinPp ? "level" : g > 0 ? "long" : "short",
    from: points[0].timestamp, to: last.timestamp,
  };
}
