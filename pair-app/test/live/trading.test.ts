// Runs the app's real trade code against Phoenix's live program. Simulation only: nothing is signed or sent.
// Public account state is used as input and never printed.
import { afterAll, describe, expect, it } from "vitest";
import * as kit from "@solana/kit";
import { createTrading, httpRpc, TradeError, type Order } from "../../src/lib/trading";
import { closeLegs, type Pair } from "../../src/lib/rules";
import { getMarkets } from "../../src/lib/data";
const getStats = async (s: string) => ({ mark: (await (await fetch(`https://perp-api.phoenix.trade/v1/market/${s}/stats/latest`)).json()).mark_price as number });

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const PHX = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const rpc = httpRpc(RPC), trading = createTrading(rpc, RPC);
afterAll(() => trading.dispose());
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function* wallets() {
  const seen = new Set<string>();
  for (const s of ["NVDA", "SOL", "ETH", "BTC", "AMD", "HYPE", "TSLA", "GOLD"]) {
    const body: any = await (await fetch(`https://perp-api.phoenix.trade/v1/trades/${s}/fills?limit=120`)).json();
    const rows: any[] = Array.isArray(body) ? body : (Object.values(body).find(Array.isArray) as any[]) ?? [];
    for (const sig of [...new Set(rows.filter((x) => /^Place/.test(x.instructionType)).map((x) => x.transactionSignature))].slice(0, 12)) {
      await sleep(600);
      const tx = await rpc("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]).catch(() => null);
      for (const ix of tx?.transaction.message.instructions ?? []) {
        const auth = ix.programId === PHX && ix.accounts?.length >= 10 ? ix.accounts[3] : null;
        if (!auth || seen.has(auth)) continue;
        seen.add(auth);
        const acct = await trading.loadAccount(auth).catch(() => null);
        if (acct && acct.collateralUsd > 30) yield { auth, acct };
      }
    }
  }
}
async function simulateFinal(_wallet: string, tx: Uint8Array) {
  const r = await rpc("simulateTransaction", [kit.getBase64Decoder().decode(tx), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }]);
  return r.value;
}

describe("app trade code on the live program", () => {
  it("opens a pair, refuses an unfillable one, and closes an existing pair", async () => {
    const markets = await getMarkets(), m = (s: string) => markets.find((x) => x.symbol === s)!;
    const [A, B] = [m("NVDA"), m("MEGA")];
    const [pa, pb] = [(await getStats(A.symbol)).mark, (await getStats(B.symbol)).mark];
    const openOrders = (limitB: number): Order[] => [
      { symbol: A.symbol, assetId: A.assetId, dir: "buy", lots: 100n, limit: pa * 1.01, reduceOnly: false },
      { symbol: B.symbol, assetId: B.assetId, dir: "sell", lots: 100n, limit: limitB, reduceOnly: false },
    ];
    let opened = false, refused = false, closed = false, tried = 0;
    for await (const { auth, acct } of wallets()) {
      if (++tried > 25) break;
      if (!opened && !acct.positions.has(A.assetId) && !acct.positions.has(B.assetId)) {
        try {
          const prepared = await trading.prepare(auth, openOrders(pb * 0.99));
          expect(prepared.transaction.length).toBeLessThanOrEqual(1232);
          const fin = await simulateFinal(auth, prepared.transaction); // the exact bytes the wallet would sign, with the tightened compute limit
          expect(fin.err).toBeNull();
          console.log(`open: ${prepared.transaction.length} bytes, compute used ${fin.unitsConsumed}`);
          opened = true;
          await expect(trading.prepare(auth, openOrders(pb * 1.1))).rejects.toMatchObject({ code: 24578 });
          refused = true;
        } catch (e) { if (!(e instanceof TradeError) || opened) throw e; console.log("skip account:", e.message); }
      }
      // Any account holding a long and a short works as an "existing pair".
      const longs = [...acct.positions].filter(([, v]) => v > 0n), shorts = [...acct.positions].filter(([, v]) => v < 0n);
      if (!closed && longs.length && shorts.length) {
        const ml = markets.find((x) => x.assetId === longs[0][0]), ms = markets.find((x) => x.assetId === shorts[0][0]);
        if (ml && ms) {
          const pair: Pair = { id: "t", wallet: auth, openedAt: 0, signature: "",
            long: { symbol: ml.symbol, assetId: ml.assetId, lots: String(longs[0][1]), entry: 0, lotDecimals: ml.lotDecimals },
            short: { symbol: ms.symbol, assetId: ms.assetId, lots: String(-shorts[0][1]), entry: 0, lotDecimals: ms.lotDecimals } };
          const legs = closeLegs(pair, acct.positions);
          const orders = await Promise.all(legs.map(async (l) => { const mk = (await getStats(l.symbol)).mark; return { ...l, limit: l.dir === "buy" ? mk * 1.01 : mk * 0.99, reduceOnly: true }; }));
          try {
            const prepared = await trading.prepare(auth, orders);
            const fin = await simulateFinal(auth, prepared.transaction);
            expect(fin.err).toBeNull();
            console.log(`close both: ${legs.length} orders, compute used ${fin.unitsConsumed}`);
            closed = true;
          } catch (e) { if (!(e instanceof TradeError)) throw e; console.log("skip close:", e.message); }
        }
      }
      if (opened && refused && closed) break;
    }
    console.log({ tried, opened, refused, closed });
    expect(opened && refused && closed).toBe(true);
  });
});
