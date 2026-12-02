const API = "https://perp-api.phoenix.trade";
export type Market = {
  symbol: string; assetId: string; name: string; assetClass: string; lotDecimals: number;
  takerFee: number; maxLeverage: number | null; afterHours: boolean; nextChange: string | null;
};
export type Candle = { time: number; close: number };
export type Range = "1D" | "7D" | "30D";
const RANGES: Record<Range, [string, number]> = { "1D": ["15m", 96], "7D": ["1h", 168], "30D": ["4h", 180] };

/** Phoenix asks clients to slow down with 429 + retry-after. Wait as told, then retry a few times. */
async function get<T>(path: string, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    let r: Response | null = null;
    try { r = await fetch(API + path, { signal: AbortSignal.timeout(15_000) }); } catch { if (i >= tries) throw new Error("Can't reach Phoenix right now"); }
    if (r?.ok) return r.json() as Promise<T>;
    const retryable = !r || r.status === 429 || r.status >= 500;
    if (!retryable || i >= tries) throw new Error(r?.status === 429 ? "Phoenix is limiting requests right now" : "Phoenix data is unavailable");
    const after = Number(r?.headers.get("retry-after"));
    await new Promise((res) => setTimeout(res, Math.min(10_000, after > 0 ? after * 1000 : 1200 * i)));
  }
}

/** Active markets that allow cross margin. Isolated-only markets need a different account setup. */
export async function getMarkets(): Promise<Market[]> {
  const raw = await get<any>("/v1/view/exchange/markets");
  const list: any[] = Array.isArray(raw) ? raw : raw.markets ?? raw.data ?? [];
  return list.filter((m) => m.marketStatus === "active" && !m.isolatedOnly).map((m) => ({
    symbol: m.symbol, assetId: String(m.assetId), name: m.metadata?.name ?? m.symbol,
    assetClass: m.metadata?.assetClass ?? "other", lotDecimals: m.baseLotsDecimals, takerFee: m.takerFee,
    maxLeverage: m.leverageTiers?.[0]?.maxLeverage ?? null,
    afterHours: Boolean(m.commodityMetadata?.isAfterHours), nextChange: m.metadata?.calendar?.nextMarketTransitionUtc ?? null,
  })).sort((a, b) => a.symbol.localeCompare(b.symbol));
}
export async function getCandles(symbol: string, range: Range): Promise<Candle[]> {
  const [tf, limit] = RANGES[range];
  const rows = await get<any[]>(`/v1/candles/${encodeURIComponent(symbol)}?timeframe=${tf}&limit=${limit}`);
  // Mark price, not last trade: thin markets can go hours without a trade.
  return rows.map((c) => ({ time: c.time, close: c.markClose ?? c.close })).filter((c) => c.close > 0).sort((a, b) => a.time - b.time);
}
