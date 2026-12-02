/** Display formatting only. Never feed these strings back into financial logic. */
export const usd = (n: number, decimals = 2) =>
  (n < 0 ? "−" : "") + "$" + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Prices under $1 need more decimals to be meaningful. */
export const price = (n: number) => usd(n, n < 1 ? 5 : 2);

export const units = (n: number) => n.toLocaleString(undefined, { maximumSignificantDigits: 6 });

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export const percent = (fraction: number, decimals = 1) => `${(fraction * 100).toFixed(decimals)}%`;

/** Signed percentage with a real minus sign: "+2.10%", "−0.48%". */
export const signedPct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(Math.abs(x) < 10 ? 2 : 1)}%`;

/** Gap size in percentage points, without a sign (the sentence says who is ahead). */
export const gapPoints = (x: number) => `${Math.abs(x).toFixed(Math.abs(x) < 10 ? 2 : 1)} ${Math.abs(x) >= 0.995 && Math.abs(x) < 1.005 ? "point" : "points"}`;
