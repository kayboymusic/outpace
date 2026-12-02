import { z } from "zod";
import { phoenixGet, PhoenixHttpError } from "./rest";

/**
 * Phoenix's own view of a trader (GET /v1/trader/state/{authority}, public): what the account may do, and its margin.
 * Read-only and advisory. Simulation against the program stays the final judge of whether a trade can execute.
 */
export interface TraderState {
  canPlaceMarketOrders: boolean;
  canIncreaseRisk: boolean;
  canReduceRisk: boolean;
  effectiveCollateralUsd: number;
  initialMarginUsd: number;
  /** Effective collateral not already used as initial margin: room for new positions. */
  availableCollateralUsd: number;
  riskState: string;
  riskTier: string;
  /** Per symbol: margin held by resting limit orders (> 0 means orders are resting), and liquidation price if known. */
  markets: Map<string, { limitOrderMarginUsd: number; liquidationPrice: number | null }>;
  /** Per symbol: Phoenix's own record of each open position, including the actual average entry price. */
  positions: Map<string, { lots: bigint; entryPriceUsd: number }>;
}

const Amount = z.object({ value: z.union([z.number(), z.string()]), decimals: z.number().int() }).loose();
const usdOf = (a: z.infer<typeof Amount> | undefined) => (a ? Number(a.value) / 10 ** a.decimals : 0);
const Capability = z.object({ immediate: z.boolean() }).loose();
const MarketMargin = z.object({ limitOrderMargin: Amount.optional(), liquidationPrice: z.unknown().optional() }).loose();
const Position = z.object({ symbol: z.string(), basePositionLots: z.string().regex(/^-?\d+$/), entryPriceUsd: z.string() }).loose();
const Snapshot = z.object({
  snapshot: z.object({
    capabilities: z.object({
      capabilities: z.object({ placeMarketOrder: Capability, riskIncreasingTrade: Capability, riskReducingTrade: Capability }).loose(),
    }).loose(),
    subaccounts: z.array(z.object({
      subaccountIndex: z.number(),
      positions: z.array(Position).optional(),
      margin: z.object({
        effectiveCollateral: Amount, initialMargin: Amount, riskState: z.string(), riskTier: z.string(),
        positions: z.record(z.string(), MarketMargin).optional(),
      }).loose(),
    }).loose()),
  }).loose(),
}).loose();

const priceOf = (v: unknown): number | null => {
  if (typeof v === "number") return v > 0 ? v : null;
  if (typeof v === "string") { const n = Number(v); return n > 0 ? n : null; }
  if (v && typeof v === "object" && "value" in v && "decimals" in v) { const n = Number((v as any).value) / 10 ** Number((v as any).decimals); return n > 0 ? n : null; }
  return null;
};

export function normalizeTraderState(raw: unknown): TraderState | null {
  const parsed = Snapshot.safeParse(raw);
  if (!parsed.success) return null;
  const caps = parsed.data.snapshot.capabilities.capabilities;
  const cross = parsed.data.snapshot.subaccounts.find((s) => s.subaccountIndex === 0);
  if (!cross) return null;
  const m = cross.margin;
  const effective = usdOf(m.effectiveCollateral), initial = usdOf(m.initialMargin);
  const markets = new Map(Object.entries(m.positions ?? {}).map(([symbol, p]) => [symbol, { limitOrderMarginUsd: usdOf(p.limitOrderMargin), liquidationPrice: priceOf(p.liquidationPrice) }]));
  return {
    canPlaceMarketOrders: caps.placeMarketOrder.immediate,
    canIncreaseRisk: caps.riskIncreasingTrade.immediate,
    canReduceRisk: caps.riskReducingTrade.immediate,
    effectiveCollateralUsd: effective, initialMarginUsd: initial, availableCollateralUsd: Math.max(0, effective - initial),
    riskState: m.riskState, riskTier: m.riskTier, markets,
    positions: new Map((cross.positions ?? []).filter((p) => p.basePositionLots !== "0").map((p) => [p.symbol, { lots: BigInt(p.basePositionLots), entryPriceUsd: Number(p.entryPriceUsd) }])),
  };
}

/** `null` = no trader account (or a response Outpace can't read, which is treated the same: don't trade on it). */
export async function fetchTraderState(authority: string): Promise<TraderState | null> {
  try { return normalizeTraderState(await phoenixGet<unknown>(`/v1/trader/state/${encodeURIComponent(authority)}`, 2)); }
  catch (e) { if (e instanceof PhoenixHttpError && e.status === 404) return null; throw e; }
}
