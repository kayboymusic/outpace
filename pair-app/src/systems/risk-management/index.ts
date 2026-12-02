import type { AccountSnapshot, MarketDefinition, RiskFinding } from "../../domain/contracts";
import { canClose, canOpen, canSimulate, tradingMode } from "../../config/feature-flags";
import type { TradingMode } from "../../config/environment";
import { overlapping } from "../portfolio/reconcile";

/**
 * Deterministic pre-trade gate (SYS-08). Blocking findings disable the action; warnings are shown but don't block.
 * Quote-level rules (size, liquidity, freshness, imbalance) live in trade-quote; simulation is the final gate.
 */
export function evaluateOpening(i: {
  account: AccountSnapshot | null | undefined; long: MarketDefinition; short: MarketDefinition;
  hasPendingExecution: boolean; mode?: TradingMode;
}): RiskFinding[] {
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
  const afterHours = [i.long, i.short].filter((m) => m.afterHours).map((m) => m.symbol);
  if (afterHours.length) f.push({ code: "SESSION", severity: "warning", message: `${afterHours.join(" and ")} ${afterHours.length > 1 ? "are" : "is"} trading outside regular market hours. Prices can move faster and fewer orders are on offer.` });
  return f;
}

/** Closing is risk-reducing: opening caps and existing-position rules never apply to it (spec §5.6, UNIT-013). */
export function evaluateClosing(i: { hasPendingExecution: boolean; pricesFresh: boolean; mode?: TradingMode }): RiskFinding[] {
  const f: RiskFinding[] = [];
  const mode = i.mode ?? tradingMode;
  if (!canSimulate(mode)) f.push({ code: "TRADING_PAUSED", severity: "blocking", message: "Trading through Outpace is paused." });
  else if (!canClose(mode)) f.push({ code: "TRADING_PAUSED", severity: "info", message: "Live closing is off, so this will run as a simulation only." });
  if (i.hasPendingExecution) f.push({ code: "TRANSACTION_UNKNOWN", severity: "blocking", message: "Waiting for your last trade to be confirmed." });
  if (!i.pricesFresh) f.push({ code: "STALE_QUOTE", severity: "blocking", message: "Waiting for live prices." });
  return f;
}

export const isBlocked = (findings: RiskFinding[]) => findings.some((x) => x.severity === "blocking");
