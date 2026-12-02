import { decodeTrader } from "@ellipsis-labs/rise";
import type { AccountSnapshot, Positions } from "../../domain/contracts";
import { fromBase64 } from "../solana/transaction-builder";
import type { Rpc } from "../solana/rpc-adapter";
import type { PhoenixGateway } from "./client";

/** Decode a Phoenix trader account (cross margin, PDA index 0, subaccount 0) into positions and USDC collateral. */
export function decodeTraderAccount(base64: string): { positions: Positions; collateralUsd: number } {
  const t = decodeTrader(fromBase64(base64)) as any;
  const raw = t.positions;
  const list: any[] = Array.isArray(raw) ? raw : typeof raw?.entries === "function" ? [...raw.entries()] : raw?.entries ?? [];
  const positions: Positions = new Map();
  for (const e of list) {
    const [id, p] = Array.isArray(e) ? e : [e.key, e.value];
    const lots = BigInt(p.baseLotPosition);
    if (lots !== 0n) positions.set(String(id), lots);
  }
  return { positions, collateralUsd: Number(t.state.quoteLotCollateral) / 1e6 };
}

export function createAccountReader(phoenix: PhoenixGateway, rpc: Rpc) {
  /** Derived locally (a PDA), so no network call. */
  async function traderAddress(wallet: string): Promise<string> {
    return String(await phoenix.client.pda.getTraderAddress({ authority: wallet as any, traderPdaIndex: 0, subaccountIndex: 0 } as any));
  }
  /** `null` means the wallet has no Phoenix account yet. */
  async function loadAccount(wallet: string): Promise<AccountSnapshot | null> {
    const trader = await traderAddress(wallet);
    const r = await rpc<any>("getAccountInfo", [trader, { encoding: "base64", commitment: "confirmed" }]);
    if (!r.value) return null;
    return { walletAddress: wallet, tradingAccountAddress: trader, fetchedAt: Date.now(), ...decodeTraderAccount(r.value.data[0]) };
  }
  return { traderAddress, loadAccount };
}
export type AccountReader = ReturnType<typeof createAccountReader>;
