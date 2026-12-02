import type { AccountSnapshot, MarketDefinition, RiskFinding } from "../../domain/contracts";
import { canClose, canOpen, canSimulate, tradingMode } from "../../config/feature-flags";
import type { TradingMode } from "../../config/environment";
import { overlapping } from "../portfolio/reconcile";
import type { TraderState } from "../../infrastructure/phoenix/trader-state-adapter";
import { networkFeeLamports } from "../../infrastructure/solana/transaction-builder";
import { bpsToFraction, RISK_POLICY, type RiskPolicy } from "../../config/risk-policy";
import type { OpenQuote } from "../trade-quote/quote";
import { estimateInitialMarginUsd } from "../trade-execution/review";
import { usd } from "../../shared/format";

/** The most a transaction can cost in fees at the maximum compute limit, for the SOL check before simulation. */
export const maxFeeLamports = (p: RiskPolicy = RISK_POLICY) => networkFeeLamports(p.maxComputeUnits, p.priorityFeeMicroLamports);
const solText = (lamports: number) => `${(lamports / 1e9).toFixed(6).replace(/0+$/, "")} SOL`;
const SESSION_WARNING_MS = 30 * 60_000;
/** Warn when estimated funding costs more than 0.05% of gross exposure a day (about 18% a year). */
const FUNDING_WARNING_PER_DAY = 0.0005;

/**
 * Deterministic pre-trade gate (SYS-08). Blocking findings disable the action; warnings are shown but don't block.
 * Quote-level rules (size, liquidity, freshness, imbalance) live in trade-quote; simulation is the final gate.
 */
export function evaluateOpening(i: {
  account: AccountSnapshot | null | undefined; long: MarketDefinition; short: MarketDefinition;
  hasPendingExecution: boolean; mode?: TradingMode;
  /** Phoenix's view of the account; undefined while loading (its checks are then skipped, simulation still applies). */
  traderState?: TraderState | null; walletLamports?: number;
  quote?: OpenQuote; slippageBps?: number; now?: number; policy?: RiskPolicy;
}): RiskFinding[] {
  const policy = i.policy ?? RISK_POLICY;
  const f: RiskFinding[] = [];
  const mode = i.mode ?? tradingMode;
  if (!canSimulate(mode)) f.push({ code: "TRADING_PAUSED", severity: "blocking", message: "Trading through Outpace is paused." });
  else if (!canOpen(mode)) f.push({ code: "TRADING_PAUSED", severity: "info", message: "Live opening is off, so this will run as a simulation only." });
  if (i.hasPendingExecution) f.push({ code: "TRANSACTION_UNKNOWN", severity: "blocking", message: "Waiting for your last trade to be confirmed." });
  if (i.account === undefined) f.push({ code: "ACCOUNT_LOADING", severity: "blocking", message: "Checking your Phoenix account…" });
  else if (i.account === null) f.push({ code: "ACCOUNT_NOT_FOUND", severity: "blocking", message: "This wallet doesn't have a Phoenix account yet." });
  else {
    const held = overlapping([i.long.id, i.short.id], i.account.positions);
    if (held.length) {
      const names = held.map((id) => (id === i.long.id ? i.long.symbol : i.short.symbol)).join(" and ");
      f.push({ code: "EXISTING_POSITION", severity: "blocking", message: `You already hold ${names}. This app only opens pairs in markets you don't already hold, so the two can't get mixed up.` });
    }
    if (i.account.collateralUsd <= 0) f.push({ code: "INSUFFICIENT_COLLATERAL", severity: "warning", message: "Your Phoenix account has no USDC collateral." });
  }
  const ts = i.traderState;
  if (ts && (!ts.canPlaceMarketOrders || !ts.canIncreaseRisk))
    f.push({ code: "ACCESS_RESTRICTED", severity: "blocking", message: "Phoenix isn't letting this account open new positions right now." });
  if (ts) {
    const resting = [i.long, i.short].filter((m) => (ts.markets.get(m.symbol)?.limitOrderMarginUsd ?? 0) > 0).map((m) => m.symbol);
    if (resting.length) f.push({ code: "CONFLICTING_ORDERS", severity: "blocking", message: `You have open limit orders in ${resting.join(" and ")} on Phoenix. Cancel them first, so they can't fill into this pair.` });
  }
  if (i.walletLamports !== undefined && i.walletLamports < maxFeeLamports(policy))
    f.push({ code: "INSUFFICIENT_SOL", severity: "blocking", message: `Your wallet needs about ${solText(maxFeeLamports(policy))} to pay Solana network fees.` });
  if (i.quote && ts) {
    const margin = estimateInitialMarginUsd([{ usd: i.quote.longUsd, maxLeverage: i.long.maxLeverage }, { usd: i.quote.shortUsd, maxLeverage: i.short.maxLeverage }]);
    const noCollateral = f.some((x) => x.code === "INSUFFICIENT_COLLATERAL"); // already told to add collateral
    if (margin !== null && margin > ts.availableCollateralUsd && !noCollateral)
      f.push({ code: "INSUFFICIENT_COLLATERAL", severity: "warning", message: `This pair needs about ${usd(margin)} of margin, and you have about ${usd(ts.availableCollateralUsd)} available.` });
  }
  if (i.quote) {
    const daily = i.quote.fundingPerDayUsd;
    if (daily !== null && daily > i.quote.grossUsd * FUNDING_WARNING_PER_DAY)
      f.push({ code: "FUNDING_COST", severity: "warning", message: `Funding is high right now: about ${usd(daily)} a day at today's rates.` });
    const impact = Math.max(i.quote.longFill.impact, i.quote.shortFill.impact);
    if (i.slippageBps && impact > bpsToFraction(i.slippageBps) / 2)
      f.push({ code: "PRICE_IMPACT", severity: "warning", message: `This size moves the price about ${(impact * 100).toFixed(2)}%, close to your limit. A smaller amount fills closer to the current price.` });
  }
  const now = i.now ?? Date.now();
  for (const m of [i.long, i.short]) {
    const at = m.nextSessionChangeAt ? Date.parse(m.nextSessionChangeAt) : NaN;
    if (at > now && at - now <= SESSION_WARNING_MS)
      f.push({ code: "SESSION_CHANGE", severity: "warning", assetId: m.id, message: `${m.symbol}'s trading session changes in ${Math.max(1, Math.round((at - now) / 60_000))} minutes, when prices can jump.` });
  }
  const afterHours = [i.long, i.short].filter((m) => m.afterHours).map((m) => m.symbol);
  if (afterHours.length) f.push({ code: "SESSION", severity: "warning", message: `${afterHours.join(" and ")} ${afterHours.length > 1 ? "are" : "is"} trading outside regular market hours. Prices can move faster and fewer orders are on offer.` });
  return f;
}

/** Closing is risk-reducing: opening caps and existing-position rules never apply to it (spec §5.6, UNIT-013). */
export function evaluateClosing(i: {
  hasPendingExecution: boolean; pricesFresh: boolean; mode?: TradingMode;
  traderState?: TraderState | null; walletLamports?: number; policy?: RiskPolicy;
}): RiskFinding[] {
  const f: RiskFinding[] = [];
  const mode = i.mode ?? tradingMode;
  if (!canSimulate(mode)) f.push({ code: "TRADING_PAUSED", severity: "blocking", message: "Trading through Outpace is paused." });
  else if (!canClose(mode)) f.push({ code: "TRADING_PAUSED", severity: "info", message: "Live closing is off, so this will run as a simulation only." });
  if (i.hasPendingExecution) f.push({ code: "TRANSACTION_UNKNOWN", severity: "blocking", message: "Waiting for your last trade to be confirmed." });
  if (!i.pricesFresh) f.push({ code: "STALE_QUOTE", severity: "blocking", message: "Waiting for live prices." });
  if (i.traderState && !i.traderState.canReduceRisk)
    f.push({ code: "ACCESS_RESTRICTED", severity: "blocking", message: "Phoenix isn't letting this account trade right now. Your positions stay on Phoenix." });
  if (i.walletLamports !== undefined && i.walletLamports < maxFeeLamports(i.policy))
    f.push({ code: "INSUFFICIENT_SOL", severity: "blocking", message: `Your wallet needs about ${solText(maxFeeLamports(i.policy))} to pay Solana network fees.` });
  return f;
}

export const isBlocked = (findings: RiskFinding[]) => findings.some((x) => x.severity === "blocking");
