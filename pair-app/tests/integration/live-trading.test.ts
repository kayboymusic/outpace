// Runs the app's real trade code against Phoenix's live program. Simulation only: nothing is signed or sent.
// Public account state from recent Phoenix traders is used as read-only input and never printed.
import { afterAll, describe, expect, it } from "vitest";
import { createPhoenixGateway } from "../../src/infrastructure/phoenix/client";
import { createAccountReader } from "../../src/infrastructure/phoenix/account-adapter";
import { fetchMarkets } from "../../src/infrastructure/phoenix/market-adapter";
import { httpRpc } from "../../src/infrastructure/solana/rpc-adapter";
import { sameMessage, toBase64 } from "../../src/infrastructure/solana/transaction-builder";
import { createTradePreparer } from "../../src/systems/trade-execution";
import { closeLegs } from "../../src/systems/portfolio";
import { AppError } from "../../src/domain/errors";
import type { OrderIntent, PairRecord } from "../../src/domain/contracts";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const PHX = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const rpc = httpRpc(RPC), phoenix = createPhoenixGateway(RPC), accounts = createAccountReader(phoenix, rpc);
const preparer = createTradePreparer({ phoenix, accounts, rpc });
afterAll(() => phoenix.dispose());
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const mark = async (s: string) => (await (await fetch(`https://perp-api.phoenix.trade/v1/market/${s}/stats/latest`)).json()).mark_price as number;

async function* traders() {
  const seen = new Set<string>();
  for (const s of ["NVDA", "SOL", "ETH", "BTC", "AMD", "HYPE", "TSLA", "SPY"]) {
    const body: any = await (await fetch(`https://perp-api.phoenix.trade/v1/trades/${s}/fills?limit=120`)).json();
    const rows: any[] = Array.isArray(body) ? body : (Object.values(body).find(Array.isArray) as any[]) ?? [];
    for (const sig of [...new Set(rows.filter((x) => /^Place/.test(x.instructionType)).map((x) => x.transactionSignature))].slice(0, 12)) {
      await sleep(600);
      const tx = await rpc<any>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]).catch(() => null);
      for (const ix of tx?.transaction.message.instructions ?? []) {
        const auth = ix.programId === PHX && ix.accounts?.length >= 10 ? ix.accounts[3] : null;
        if (!auth || seen.has(auth)) continue;
        seen.add(auth);
        const acct = await accounts.loadAccount(auth).catch(() => null);
        if (acct && acct.collateralUsd > 30) yield { auth, acct };
      }
    }
  }
}
const simulateFinal = async (tx: Uint8Array) =>
  (await rpc<any>("simulateTransaction", [toBase64(tx), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }])).value;

describe("app trade code on the live Phoenix program (INT-006, INT-007, INT-009, INT-011)", () => {
  it("opens a pair, refuses an unfillable one, and closes an existing pair", async () => {
    const markets = await fetchMarkets(), m = (s: string) => markets.find((x) => x.symbol === s)!;
    const [A, B] = [m("NVDA"), m("MEGA")];
    const [pa, pb] = [await mark(A.symbol), await mark(B.symbol)];
    const open = (limitB: number): OrderIntent[] => [
      { symbol: A.symbol, assetId: A.id, side: "buy", lots: 100n, limitPrice: pa * 1.01, reduceOnly: false },
      { symbol: B.symbol, assetId: B.id, side: "sell", lots: 100n, limitPrice: limitB, reduceOnly: false },
    ];
    let opened = false, refused = false, closed = false, tried = 0;
    for await (const { auth, acct } of traders()) {
      if (++tried > 25) break;
      if (!opened && !acct.positions.has(A.id) && !acct.positions.has(B.id)) {
        try {
          const prepared = await preparer.prepare(auth, open(pb * 0.99));
          expect(prepared.transaction.length).toBeLessThanOrEqual(1232);
          const fin = await simulateFinal(prepared.transaction); // the exact bytes the wallet would sign, with the tightened compute limit
          expect(fin.err).toBeNull();
          console.log(`open: ${prepared.transaction.length} bytes, compute used ${fin.unitsConsumed}`);
          // The review's numbers come from the same transaction: expected positions, compute limit and fee ceiling.
          expect(prepared.expectedPositions.get(A.id)).toBe(100n);
          expect(prepared.expectedPositions.get(B.id)).toBe(-100n);
          expect(prepared.computeUnits).toBeGreaterThanOrEqual(fin.unitsConsumed);
          expect(prepared.maxNetworkFeeLamports).toBeLessThanOrEqual(33_000);
          // A wallet's signature changes only the signature bytes; any other change must be caught.
          const signedLike = prepared.transaction.slice(); signedLike.fill(7, 1, 65);
          expect(sameMessage(signedLike, prepared.transaction)).toBe(true);
          const tampered = signedLike.slice(); tampered[tampered.length - 1] ^= 1;
          expect(sameMessage(tampered, prepared.transaction)).toBe(false);
          opened = true;
          await expect(preparer.prepare(auth, open(pb * 1.1))).rejects.toMatchObject({ code: "INSUFFICIENT_LIQUIDITY", opts: { programCode: 24578 } });
          refused = true;
        } catch (e) { if (!(e instanceof AppError) || opened) throw e; console.log("skip account:", e.code); }
      }
      const longs = [...acct.positions].filter(([, v]) => v > 0n), shorts = [...acct.positions].filter(([, v]) => v < 0n);
      if (!closed && longs.length && shorts.length) {
        const ml = markets.find((x) => x.id === longs[0][0]), ms = markets.find((x) => x.id === shorts[0][0]);
        if (ml && ms) {
          const pair: PairRecord = { schemaVersion: 1, id: "t", network: "mainnet", walletAddress: auth, accountAddress: acct.tradingAccountAddress,
            long: { symbol: ml.symbol, assetId: ml.id, lots: String(longs[0][1]), entry: 1, lotDecimals: ml.lotDecimals },
            short: { symbol: ms.symbol, assetId: ms.id, lots: String(-shorts[0][1]), entry: 1, lotDecimals: ms.lotDecimals },
            openingSignature: "", closingSignatures: [], openedAt: 0 };
          const orders = await Promise.all(closeLegs(pair, acct.positions).map(async (l): Promise<OrderIntent> => {
            const p = await mark(l.symbol);
            return { symbol: l.symbol, assetId: l.assetId, side: l.side, lots: l.lots, limitPrice: l.side === "buy" ? p * 1.01 : p * 0.99, reduceOnly: true };
          }));
          try {
            const prepared = await preparer.prepare(auth, orders);
            const fin = await simulateFinal(prepared.transaction);
            expect(fin.err).toBeNull();
            console.log(`close both: ${orders.length} orders, compute used ${fin.unitsConsumed}`);
            closed = true;
          } catch (e) { if (!(e instanceof AppError)) throw e; console.log("skip close:", e.code); }
        }
      }
      if (opened && refused && closed) break;
    }
    console.log({ tried, opened, refused, closed });
    expect(opened && refused && closed).toBe(true);
  });
});
