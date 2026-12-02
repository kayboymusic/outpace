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
