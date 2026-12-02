import type { OrderIntent, Positions } from "../../domain/contracts";
import { AppError, fromTransactionError } from "../../domain/errors";
import { decodeTraderAccount } from "../../infrastructure/phoenix/account-adapter";
import type { Rpc } from "../../infrastructure/solana/rpc-adapter";
import { toBase64 } from "../../infrastructure/solana/transaction-builder";

/** The exact position change each order should cause, per asset ID. */
export function expectedChanges(orders: OrderIntent[]): Map<string, bigint> {
  const changes = new Map<string, bigint>();
  for (const o of orders) changes.set(o.assetId, (changes.get(o.assetId) ?? 0n) + (o.side === "buy" ? o.lots : -o.lots));
  return changes;
}

/** True only if every position, including unrelated ones, is exactly what the trade should produce (SIM-004–007). */
export function matchesExpected(before: Positions, after: Positions, changes: Map<string, bigint>): boolean {
  for (const id of new Set([...before.keys(), ...after.keys(), ...changes.keys()])) {
    if ((after.get(id) ?? 0n) !== (before.get(id) ?? 0n) + (changes.get(id) ?? 0n)) return false;
  }
  return true;
}

/**
 * Simulate the exact transaction and check the resulting trader account. Throws an AppError on any failure,
 * so signing can never be requested after a failed check (SYS-10).
 */
export async function simulateAndVerify(opts: {
  rpc: Rpc; transaction: Uint8Array; traderAddress: string; before: Positions; orders: OrderIntent[];
}): Promise<{ unitsConsumed: number }> {
  const sim = (await opts.rpc<any>("simulateTransaction", [toBase64(opts.transaction), {
    encoding: "base64", sigVerify: false, commitment: "confirmed", accounts: { encoding: "base64", addresses: [opts.traderAddress] },
  }])).value;
  if (sim.err) throw fromTransactionError(sim.err);
  const data = sim.accounts?.[0]?.data?.[0];
  if (!data) throw new AppError("SIMULATION_FAILED", "The trade couldn't be checked, so it was stopped.");
  if (!matchesExpected(opts.before, decodeTraderAccount(data).positions, expectedChanges(opts.orders)))
    throw new AppError("POSITION_MISMATCH", "Your positions changed while this trade was being checked, so it was stopped. Refresh and try again.");
  return { unitsConsumed: Number(sim.unitsConsumed ?? 0) };
}
