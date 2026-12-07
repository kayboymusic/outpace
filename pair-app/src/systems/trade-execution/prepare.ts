import type { OrderIntent, PreparedTrade } from "../../domain/contracts";
import { AppError } from "../../domain/errors";
import { RISK_POLICY, type RiskPolicy } from "../../config/risk-policy";
import type { AccountReader } from "../../infrastructure/phoenix/account-adapter";
import type { PhoenixGateway } from "../../infrastructure/phoenix/client";
import { buildFullFillOrder } from "../../infrastructure/phoenix/order-adapter";
import type { Rpc } from "../../infrastructure/solana/rpc-adapter";
import { compileTransaction, networkFeeLamports } from "../../infrastructure/solana/transaction-builder";
import { expectedChanges, simulateAndVerify } from "../simulation";

/**
 * Build both orders into one transaction, simulate it, and verify the resulting positions (spec §11.1 steps 1–6).
 * The returned bytes are exactly what the wallet is asked to sign.
 */
export function createTradePreparer(deps: { phoenix: PhoenixGateway; accounts: AccountReader; rpc: Rpc; policy?: RiskPolicy }) {
  const policy = deps.policy ?? RISK_POLICY;

  async function prepare(wallet: string, orders: OrderIntent[]): Promise<PreparedTrade> {
    if (orders.length < 1 || orders.length > policy.legs) throw new AppError("SIMULATION_FAILED", "A trade must have one or two orders.");
    await deps.phoenix.ready();
    const instructions = await Promise.all(orders.map((o) => buildFullFillOrder(deps.phoenix, wallet, o)));
    const before = await deps.accounts.loadAccount(wallet);
    if (!before) throw new AppError("ACCOUNT_NOT_FOUND", "This wallet doesn't have a Phoenix account yet.");
    const { value: bh, context } = await deps.rpc<any>("getLatestBlockhash", [{ commitment: "confirmed" }]);
    const build = (computeUnits: number) => compileTransaction({
      feePayer: wallet, instructions, blockhash: bh.blockhash, lastValidBlockHeight: bh.lastValidBlockHeight,
      computeUnits, priorityFeeMicroLamports: policy.priorityFeeMicroLamports,
    });
    // Simulate with the maximum budget to measure real use, then size the final limit from it.
    const { unitsConsumed } = await simulateAndVerify({ rpc: deps.rpc, transaction: build(policy.maxComputeUnits), traderAddress: before.tradingAccountAddress,
      before: before.positions, orders, minContextSlot: context?.slot });
    const units = Math.min(policy.maxComputeUnits, Math.ceil(unitsConsumed * policy.computeMargin));
    const expected = new Map<string, bigint>();
    for (const [id, delta] of expectedChanges(orders)) expected.set(id, (before.positions.get(id) ?? 0n) + delta);
    return {
      transaction: build(units), lastValidBlockHeight: bh.lastValidBlockHeight, unitsConsumed, computeUnits: units,
      maxNetworkFeeLamports: networkFeeLamports(units, policy.priorityFeeMicroLamports),
      before: before.positions, expectedPositions: expected, traderAddress: before.tradingAccountAddress, preparedAt: Date.now(),
    };
  }

  return { prepare };
}
export type TradePreparer = ReturnType<typeof createTradePreparer>;
