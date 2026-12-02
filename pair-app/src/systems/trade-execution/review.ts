import type { OrderIntent, PairRecord, PreparedTrade } from "../../domain/contracts";
import { RISK_POLICY, type RiskPolicy } from "../../config/risk-policy";

/**
 * A simulated, ready-to-sign trade shown to the user before their wallet opens (spec §5.3).
 * The numbers shown are the ones the transaction was built from: any change means a new review.
 */
export interface TradeReview {
  kind: "open" | "close";
  pair: PairRecord;
  orders: OrderIntent[];
  prepared: PreparedTrade;
  /** Display figures captured with the quote, so the review never shows numbers the transaction doesn't use. */
  figures: { legs: { symbol: string; side: "buy" | "sell"; units: number; expectedPrice: number | null; limitPrice: number; usd: number | null }[];
    grossUsd: number | null; feesUsd: number | null; fundingPerDayUsd: number | null;
    estimatedMarginUsd: number | null; availableCollateralUsd: number | null };
}

export type ReviewStatus = { ok: true; secondsLeft: number } | { ok: false; reason: "quote_expired" | "blockhash_expired" };

/** A review can be signed only while its prices are fresh (RISK-012) and its blockhash can still land. */
export function reviewStatus(r: TradeReview, now: number, blockHeight: number | null, policy: RiskPolicy = RISK_POLICY): ReviewStatus {
  const age = now - r.prepared.preparedAt;
  if (age > policy.quoteLifetimeMs) return { ok: false, reason: "quote_expired" };
  if (blockHeight !== null && blockHeight >= r.prepared.lastValidBlockHeight) return { ok: false, reason: "blockhash_expired" };
  return { ok: true, secondsLeft: Math.max(0, Math.ceil((policy.quoteLifetimeMs - age) / 1000)) };
}

/**
 * Initial margin estimate from each market's first leverage tier: notional ÷ max leverage.
 * Phoenix's real margin rules are richer; simulation decides whether collateral is sufficient.
 */
export function estimateInitialMarginUsd(legs: { usd: number; maxLeverage: number | null }[]): number | null {
  if (legs.some((l) => !l.maxLeverage || l.maxLeverage <= 0)) return null;
  return legs.reduce((sum, l) => sum + l.usd / l.maxLeverage!, 0);
}
