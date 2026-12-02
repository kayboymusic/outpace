/**
 * Stable error codes and plain-language messages (spec §19). `message` is always safe to show to the user.
 * Raw SDK or RPC text is never the primary message.
 */
export type ErrorCode =
  | "WALLET_DISCONNECTED" | "ACCOUNT_NOT_FOUND" | "ACCESS_RESTRICTED" | "MARKET_UNAVAILABLE" | "UNKNOWN_MARKET"
  | "DUPLICATE_MARKET" | "EXISTING_POSITION" | "INSUFFICIENT_COLLATERAL" | "INSUFFICIENT_SOL"
  | "SIZE_LIMIT_EXCEEDED" | "SIZE_BELOW_MINIMUM" | "INSUFFICIENT_LIQUIDITY" | "OPEN_INTEREST_CAP" | "STALE_QUOTE"
  | "SIMULATION_FAILED" | "POSITION_MISMATCH" | "SIGNATURE_REJECTED" | "TRANSACTION_FAILED"
  | "TRANSACTION_EXPIRED" | "TRANSACTION_UNKNOWN" | "RPC_UNAVAILABLE" | "PAIR_UNHEDGED"
  | "TRADING_PAUSED" | "STORAGE_UNAVAILABLE" | "COMPUTE_LIMIT";

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly opts: { retryable?: boolean; requiresReconciliation?: boolean; programCode?: number; signature?: string } = {},
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** Phoenix program error codes seen in testing, mapped to what they mean for the user. */
const PHOENIX: Record<number, [ErrorCode, string]> = {
  24578: ["INSUFFICIENT_LIQUIDITY", "Both sides couldn't fill at your price limits right now. Try a smaller amount or wait for prices to settle."],
  24581: ["OPEN_INTEREST_CAP", "This market has reached its open-interest limit, so it can't take this order."],
  24588: ["POSITION_MISMATCH", "A position changed or has already closed. Refresh before trying again."],
  24580: ["POSITION_MISMATCH", "This order would do more than reduce your position. Refresh before trying again."],
  20481: ["INSUFFICIENT_COLLATERAL", "You don't have enough collateral in Phoenix for this trade."],
  16390: ["MARKET_UNAVAILABLE", "One of these markets needs a separate isolated account, which this app doesn't support yet."],
};

/** Turn a Solana transaction error (from simulation or confirmation) into an AppError. */
export function fromTransactionError(err: unknown): AppError {
  const ix = (err as { InstructionError?: unknown[] } | null)?.InstructionError;
  const custom = Array.isArray(ix) ? (ix[1] as { Custom?: unknown } | undefined)?.Custom : undefined;
  if (typeof custom === "number") {
    const [code, message] = PHOENIX[custom] ?? ["SIMULATION_FAILED", `Phoenix rejected this trade (code ${custom}).`];
    return new AppError(code, message, { programCode: custom });
  }
  const text = JSON.stringify(err);
  if (/InsufficientFundsForFee|InvalidAccountForFee|AccountNotFound|InsufficientFundsForRent/.test(text))
    return new AppError("INSUFFICIENT_SOL", "Your wallet needs a little SOL to pay Solana network fees.");
  if (/BlockhashNotFound/.test(text)) return new AppError("RPC_UNAVAILABLE", "The Solana network was busy. Try again.", { retryable: true });
  if (/ComputationalBudgetExceeded|ProgramFailedToComplete/.test(text))
    return new AppError("COMPUTE_LIMIT", "This trade needs more processing than Solana allows. Try a different pair.");
  console.warn("[outpace] unrecognised transaction error", err); // for debugging; never shown to the user
  return new AppError("SIMULATION_FAILED", "The trade failed its check. Refresh and try again.");
}

/** Wallets report cancellation with free text; this is the only reliable signal. */
export const isWalletRejection = (e: unknown) => /reject|denied|cancel/i.test((e as Error | undefined)?.message ?? "");

/** The message to show for any failure that happened before a transaction was sent. */
export function userMessage(e: unknown): string {
  if (e instanceof AppError) return `${e.message} Nothing was traded.`;
  if (isWalletRejection(e)) return "You cancelled in your wallet. Nothing was traded.";
  return "Something went wrong before the trade was sent. Nothing was traded.";
}
