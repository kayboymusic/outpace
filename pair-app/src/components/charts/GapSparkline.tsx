import { useId } from "react";
import type { GapPoint } from "../../domain/contracts";

/**
 * Miniature of the gap chart for cards (DISC-03): both markets' % change, with the space between them shaded
 * blue where the long side leads and orange where the short side leads. Decorative: the card text carries the numbers.
 */
export function GapSparkline({ points, width = 240, height = 56 }: { points: GapPoint[]; width?: number; height?: number }) {
  const id = useId().replace(/:/g, "");
  const vals = points.flatMap((p) => [p.longReturnPct, p.shortReturnPct, 0]);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1, pad = 3;
  const X = (i: number) => pad + (i / (points.length - 1)) * (width - 2 * pad);
  const Y = (v: number) => pad + (1 - (v - lo) / span) * (height - 2 * pad);
  const line = (k: "longReturnPct" | "shortReturnPct") => points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p[k]).toFixed(1)}`).join("");
  const toEdge = (k: "longReturnPct" | "shortReturnPct", edge: number) => `${line(k)}L${X(points.length - 1).toFixed(1)},${edge}L${X(0).toFixed(1)},${edge}Z`;
  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${id}-s`}><path d={toEdge("shortReturnPct", 0)} /></clipPath>
        <clipPath id={`${id}-l`}><path d={toEdge("longReturnPct", 0)} /></clipPath>
      </defs>
      <line className="grid zero" x1={pad} x2={width - pad} y1={Y(0)} y2={Y(0)} />
      <path className="wash-long" d={toEdge("longReturnPct", height)} clipPath={`url(#${id}-s)`} />
      <path className="wash-short" d={toEdge("shortReturnPct", height)} clipPath={`url(#${id}-l)`} />
      <path className="line line-short" d={line("shortReturnPct")} vectorEffect="non-scaling-stroke" />
      <path className="line line-long" d={line("longReturnPct")} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
