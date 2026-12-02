import { z } from "zod";
import type { MarketCategory, MarketDefinition, PriceObservation } from "../../domain/contracts";
import { env } from "../../config/environment";
import { createLimiter } from "../../shared/limit";

/** At most 4 Phoenix REST requests in flight per tab: the home page loads many histories at once (spec §10.1). */
const limit = createLimiter(4);

/** Phoenix asks clients to slow down with 429 + retry-after. Wait as told, then retry a few times. */
async function get<T>(path: string, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    let r: Response | null = null;
    try { r = await limit(() => fetch(env.VITE_PHOENIX_API_URL + path, { signal: AbortSignal.timeout(15_000) })); } catch { if (i >= tries) throw new Error("Can't reach Phoenix right now"); }
    if (r?.ok) return r.json() as Promise<T>;
    const retryable = !r || r.status === 429 || r.status >= 500;
    if (!retryable || i >= tries) throw new Error(r?.status === 429 ? "Phoenix is limiting requests right now" : "Phoenix data is unavailable");
    const after = Number(r?.headers.get("retry-after"));
    await new Promise((res) => setTimeout(res, Math.min(10_000, after > 0 ? after * 1000 : 1200 * i)));
  }
}

// Runtime validation of untrusted provider data (spec INT-004). Only the fields Outpace relies on are required.
const RawMarket = z.object({
  symbol: z.string().min(1),
  assetId: z.union([z.number(), z.string()]),
  marketStatus: z.string(),
  isolatedOnly: z.boolean().optional().default(false),
  baseLotsDecimals: z.number().int().min(-18).max(18), // negative: one lot is 10^n units (e.g. kBONK, PUMP)
  takerFee: z.number().min(0).max(0.05),
  leverageTiers: z.array(z.object({ maxLeverage: z.number() }).loose()).optional(),
  commodityMetadata: z.object({ isAfterHours: z.boolean().optional() }).loose().nullish(),
  metadata: z.object({
    name: z.string().nullish(),
    assetClass: z.string().nullish(),
    calendar: z.object({ nextMarketTransitionUtc: z.string().nullish() }).loose().nullish(),
  }).loose().nullish(),
}).loose();
type RawMarketT = z.infer<typeof RawMarket>;
const RawMarkets = z.union([z.array(RawMarket), z.object({ markets: z.array(RawMarket) }).loose(), z.object({ data: z.array(RawMarket) }).loose()]);

const INDEX_FUNDS = new Set(["SPY", "QQQ", "TLT", "SOXL"]);
function categoryOf(symbol: string, assetClass: string | null | undefined): MarketCategory {
  if (INDEX_FUNDS.has(symbol)) return "index";
  if (assetClass === "crypto") return "crypto";
  if (assetClass === "equities") return "equity";
  if (assetClass === "commodities") return "commodity";
  if (/^[A-Z]{6}$/.test(symbol)) return "forex"; // EURUSD, GBPUSD, USDJPY carry no assetClass
  return "crypto";
}

export function normalizeMarkets(raw: unknown): MarketDefinition[] {
  const parsed = RawMarkets.parse(raw); // throws on a malformed response: an unknown shape must never reach trading
  const list: RawMarketT[] = Array.isArray(parsed) ? parsed
    : "markets" in parsed ? (parsed as { markets: RawMarketT[] }).markets : (parsed as { data: RawMarketT[] }).data;
  return list.map((m): MarketDefinition => {
    const active = m.marketStatus === "active";
    return {
      id: String(m.assetId),
      symbol: m.symbol,
      displayName: m.metadata?.name ?? m.symbol,
      category: categoryOf(m.symbol, m.metadata?.assetClass),
      lotDecimals: m.baseLotsDecimals,
      takerFee: m.takerFee,
      maxLeverage: m.leverageTiers?.[0]?.maxLeverage ?? null,
      status: active ? "active" : m.marketStatus === "paused" ? "halted" : "unknown",
      isolatedOnly: m.isolatedOnly,
      tradable: active && !m.isolatedOnly,
      afterHours: Boolean(m.commodityMetadata?.isAfterHours),
      nextSessionChangeAt: m.metadata?.calendar?.nextMarketTransitionUtc ?? null,
    };
  }).sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export async function fetchMarkets(): Promise<MarketDefinition[]> {
  return normalizeMarkets(await get<unknown>("/v1/view/exchange/markets"));
}

export type HistoryRange = "1D" | "7D" | "30D";
const RANGES: Record<HistoryRange, [timeframe: string, limit: number]> = { "1D": ["15m", 96], "7D": ["1h", 168], "30D": ["4h", 180] };

/** Mark-price closes, not last trades: thin markets can go hours without a trade. */
export async function fetchHistory(symbol: string, range: HistoryRange): Promise<PriceObservation[]> {
  const [tf, limit] = RANGES[range];
  const rows = await get<any[]>(`/v1/candles/${encodeURIComponent(symbol)}?timeframe=${tf}&limit=${limit}`);
  return rows.map((c) => ({ timestamp: Number(c.time), price: Number(c.markClose ?? c.close) }))
    .filter((c) => Number.isFinite(c.timestamp) && c.price > 0).sort((a, b) => a.timestamp - b.timestamp);
}
