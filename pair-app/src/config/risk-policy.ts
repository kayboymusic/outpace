/**
 * Safety limits (spec §18.1). Where the spec and the original README differ, the stricter value wins.
 * These are app safeguards: Phoenix's own full-fill and reduce-only rules are what actually protect a trade.
 */
export const RISK_POLICY = {
  legs: 2,
  /** Gross opening exposure for one pair: long notional + short notional. */
  maxGrossOpeningNotionalUsd: 250,
  minNotionalPerLegUsd: 5,
  defaultSlippageBps: 50,
  maxSlippageBps: 100,
  slippageChoicesBps: [25, 50, 100] as const,
  /** Closing uses a fixed 1% price limit; it is risk-reducing, so opening caps never apply to it. */
  closeSlippageBps: 100,
  maxOpeningImbalanceBps: 200,
  quoteLifetimeMs: 10_000,
  /**
   * Phoenix pushes an order book only when it changes, so a quiet book can be minutes old and still correct.
   * Freshness is therefore judged by the live connection: some message must have arrived within this window.
   * (Spec proposes 5s per book; measured thin markets went 5–11s between book updates.)
   */
  maxFeedSilenceMs: 5_000,
  maxConcurrentTransactions: 1,
  requireFullFill: true,
  requireSimulation: true,
  blockExistingPositions: true,
  blockConflictingOrders: true,
  maxComputeUnits: 1_400_000,
  /** Final compute limit = simulated use × this, capped at maxComputeUnits. */
  computeMargin: 1.25,
  /** Priority fee in micro-lamports per compute unit: at most 1.4M × 20,000 µL = 28,000 lamports (0.000028 SOL). */
  priorityFeeMicroLamports: 20_000n,
} as const;

export type RiskPolicy = typeof RISK_POLICY;

export const maxNotionalPerLegUsd = (p: RiskPolicy = RISK_POLICY) => p.maxGrossOpeningNotionalUsd / p.legs;
export const bpsToFraction = (bps: number) => bps / 10_000;
