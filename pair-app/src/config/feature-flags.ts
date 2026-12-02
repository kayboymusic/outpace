import { env, type TradingMode } from "./environment";

/**
 * App-level safeguards, not on-chain restrictions (spec §17.2).
 * Live trading is off unless VITE_TRADING_MODE=enabled is set explicitly.
 */
export const tradingMode: TradingMode = env.VITE_TRADING_MODE;

export const canOpen = (mode: TradingMode = tradingMode) => mode === "enabled";
export const canClose = (mode: TradingMode = tradingMode) => mode === "enabled" || mode === "close_only";
/** Simulation runs in every mode except disabled; signing only when the action is allowed. */
export const canSimulate = (mode: TradingMode = tradingMode) => mode !== "disabled";

export const callCardsEnabled = env.VITE_ENABLE_CALL_CARDS === "true";

export const TRADING_MODE_NOTICE: Record<TradingMode, string | null> = {
  enabled: null,
  simulation_only: "Live trading is off. Trades are simulated against Phoenix, and your wallet is never asked to sign.",
  close_only: "Opening new pairs is paused. You can still close pairs you hold.",
  disabled: "Trading through Outpace is paused. Your positions stay on Phoenix, where you can manage them directly.",
};
