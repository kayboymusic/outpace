import type { OrderIntent, Positions } from "../../domain/contracts";
import { AppError, fromTransactionError } from "../../domain/errors";
import { decodeTraderAccount } from "../../infrastructure/phoenix/account-adapter";
import { RpcError, type Rpc } from "../../infrastructure/solana/rpc-adapter";
import { wait } from "../../shared/time";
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
  /** The slot the blockhash was read at. A node behind it hasn't seen the blockhash yet, so it is asked to wait. */
  minContextSlot?: number;
}): Promise<{ unitsConsumed: number }> {
  const sim = await simulateOnCaughtUpNode(opts);
  if (sim.err) throw fromTransactionError(sim.err);
  const data = sim.accounts?.[0]?.data?.[0];
  if (!data) throw new AppError("SIMULATION_FAILED", "The trade couldn't be checked, so it was stopped.");
  if (!matchesExpected(opts.before, decodeTraderAccount(data).positions, expectedChanges(opts.orders)))
    throw new AppError("POSITION_MISMATCH", "Your positions changed while this trade was being checked, so it was stopped. Refresh and try again.");
  return { unitsConsumed: Number(sim.unitsConsumed ?? 0) };
}

/**
 * Providers like Helius spread requests over several nodes, so the node simulating can be a moment behind the one
 * that gave out the blockhash ("BlockhashNotFound", or "minimum context slot not reached"). Both mean "not yet",
 * not "this trade is wrong": wait briefly and ask again, a few times at most.
 */
async function simulateOnCaughtUpNode(opts: { rpc: Rpc; transaction: Uint8Array; traderAddress: string; minContextSlot?: number }): Promise<any> {
  const params = [toBase64(opts.transaction), {
    encoding: "base64", sigVerify: false, commitment: "confirmed", accounts: { encoding: "base64", addresses: [opts.traderAddress] },
    ...(opts.minContextSlot ? { minContextSlot: opts.minContextSlot } : {}),
  }];
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= 3;
    let sim: any;
    try { sim = (await opts.rpc<any>("simulateTransaction", params)).value; } catch (e) {
      if (!last && e instanceof RpcError && (e.code === -32016 || /minimum context slot/i.test(e.message))) { await wait(400 * (attempt + 1)); continue; }
      throw e;
    }
    if (!last && sim?.err && /BlockhashNotFound/.test(JSON.stringify(sim.err))) { await wait(400 * (attempt + 1)); continue; }
    return sim;
  }
}
