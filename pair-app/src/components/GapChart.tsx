import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Candle } from "../lib/data";

type Props = { buy: string; sell: string; a: Candle[]; b: Candle[]; rangeLabel: string };
const H = 260, PAD = { t: 16, r: 104, b: 28, l: 48 };
const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(Math.abs(x) < 10 ? 2 : 1)}%`;
const pts = (x: number) => `${Math.abs(x).toFixed(Math.abs(x) < 10 ? 2 : 1)} points`;

/** Round gridlines that always cover the data: the first is at or below lo, the last at or above hi. */
export function niceTicks(lo: number, hi: number, n = 4) {
  const step0 = (hi - lo) / n || 1, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0 - 1e-12)!;
  const out: number[] = [];
  for (let v = Math.floor(lo / step + 1e-9) * step; ; v += step) {
    out.push(+v.toFixed(10));
    if (v >= hi - 1e-9) break;
  }
  return out;
}

/** Both markets as % change from the start of the range, with the gap between them shaded. */
export function GapChart({ buy, sell, a, b, rangeLabel }: Props) {
  const id = useId().replace(/:/g, "");
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.round(e.contentRect.width))));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const data = useMemo(() => {
    const bm = new Map(b.map((c) => [c.time, c.close]));
    const rows = a.filter((c) => bm.has(c.time)).map((c) => ({ time: c.time, a: c.close, b: bm.get(c.time)! }));
    if (rows.length < 2) return null;
    const [a0, b0] = [rows[0].a, rows[0].b];
    return rows.map((r) => ({ time: r.time, a: (r.a / a0 - 1) * 100, b: (r.b / b0 - 1) * 100 }));
  }, [a, b]);
  if (!data) return <div className="chart-empty" ref={box}>Not enough shared price history to compare these two markets yet.</div>;

  const narrow = w < 520, pad = { ...PAD, r: narrow ? 12 : PAD.r };
  const lo = Math.min(0, ...data.flatMap((d) => [d.a, d.b])), hi = Math.max(0, ...data.flatMap((d) => [d.a, d.b]));
  const span = hi - lo || 1, ticks = niceTicks(lo - span * 0.04, hi + span * 0.04);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const X = (i: number) => pad.l + (i / (data.length - 1)) * (w - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const line = (k: "a" | "b") => data.map((d, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(d[k]).toFixed(1)}`).join("");
  const toEdge = (k: "a" | "b", edge: number) => `${line(k)}L${X(data.length - 1).toFixed(1)},${edge}L${X(0).toFixed(1)},${edge}Z`;
  const top = pad.t, bottom = H - pad.b;
  const last = data[data.length - 1], gap = last.a - last.b;
  const i = hover ?? data.length - 1, h = data[i];
  const fmtTime = (t: number, withDay = true) => new Date(t).toLocaleString(undefined, withDay ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });
  const xticks = [0, Math.floor((data.length - 1) / 2), data.length - 1];
  // End labels: keep at least 16px apart so they don't overlap.
  let la = Y(last.a), lb = Y(last.b);
  if (Math.abs(la - lb) < 16) { const mid = (la + lb) / 2, s = la <= lb ? -1 : 1; la = mid + s * 8; lb = mid - s * 8; }

  const move = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const t = (clientX - r.left - pad.l) / (w - pad.l - pad.r);
    setHover(Math.max(0, Math.min(data.length - 1, Math.round(t * (data.length - 1)))));
  };
  const leader = gap === 0 ? null : gap > 0 ? buy : sell;

  return (
    <figure className="chart" aria-label={`${buy} and ${sell} price change, ${rangeLabel}`}>
      <figcaption className="chart-head">
        <p className="chart-verdict">
          {leader ? <>Over the {rangeLabel}, <b>{leader}</b> is ahead by {pts(gap)}.</> : <>Over the {rangeLabel}, they're level.</>}
        </p>
        <p className="chart-note">
          {hover === null ? "Change since the start of the range, using Phoenix mark prices. Past moves don't predict future ones." :
            <>{fmtTime(h.time)}: {buy} {pct(h.a)}, {sell} {pct(h.b)}, gap {pts(h.a - h.b)}</>}
        </p>
      </figcaption>
      <div className="legend" aria-hidden="true">
        <span><i className="key key-buy" />{buy}, the market you buy</span>
        <span><i className="key key-sell" />{sell}, the market you sell</span>
      </div>
      <div className="chart-box" ref={box}
        tabIndex={0} role="img" aria-roledescription="interactive chart"
        aria-label={`${buy} ${pct(last.a)}, ${sell} ${pct(last.b)} over the ${rangeLabel}. Use the left and right arrow keys to move through the range.`}
        onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setHover((v) => Math.max(0, Math.min(data.length - 1, (v ?? data.length - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
        }}>
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`}>
          <defs>
            <clipPath id={`${id}-above-sell`}><path d={toEdge("b", top)} /></clipPath>
            <clipPath id={`${id}-above-buy`}><path d={toEdge("a", top)} /></clipPath>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line className={t === 0 ? "grid zero" : "grid"} x1={pad.l} x2={w - pad.r} y1={Y(t)} y2={Y(t)} />
              <text className="axis" x={pad.l - 8} y={Y(t)} dy="0.32em" textAnchor="end">{t === 0 ? "0%" : `${t > 0 ? "+" : "−"}${Math.abs(t)}%`}</text>
            </g>
          ))}
          {xticks.map((k, n) => (
            <text key={k} className="axis" x={X(k)} y={H - 8} textAnchor={n === 0 ? "start" : n === 2 ? "end" : "middle"}>{fmtTime(data[k].time, false)}</text>
          ))}
          {/* Where the buy line is higher, shade blue; where the sell line is higher, shade orange. */}
          <path className="wash-buy" d={toEdge("a", bottom)} clipPath={`url(#${id}-above-sell)`} />
          <path className="wash-sell" d={toEdge("b", bottom)} clipPath={`url(#${id}-above-buy)`} />
          <path className="line line-sell" d={line("b")} />
          <path className="line line-buy" d={line("a")} />
          {hover !== null && <line className="crosshair" x1={X(i)} x2={X(i)} y1={top} y2={bottom} />}
          <circle className="dot dot-sell" cx={X(i)} cy={Y(h.b)} r={4.5} />
          <circle className="dot dot-buy" cx={X(i)} cy={Y(h.a)} r={4.5} />
          {!narrow && <>
            <text className="end-label" x={w - pad.r + 10} y={la} dy="0.32em">{buy} {pct(last.a)}</text>
            <text className="end-label" x={w - pad.r + 10} y={lb} dy="0.32em">{sell} {pct(last.b)}</text>
          </>}
        </svg>
      </div>
      <details className="table-view">
        <summary>Show as a table</summary>
        <table>
          <thead><tr><th scope="col">Time</th><th scope="col">{buy}</th><th scope="col">{sell}</th><th scope="col">Gap</th></tr></thead>
          <tbody>
            {data.filter((_, k) => k % Math.ceil(data.length / 12) === 0 || k === data.length - 1).map((d) => (
              <tr key={d.time}><td>{fmtTime(d.time)}</td><td>{pct(d.a)}</td><td>{pct(d.b)}</td><td>{pts(d.a - d.b)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
