// Finds real Phoenix accounts for the trading journeys. Read-only: public account state from recent Phoenix traders
// is used as the starting point of a simulated chain (see fake-chain.ts). Addresses are cached locally and never printed.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createPhoenixGateway } from "../../../src/infrastructure/phoenix/client";
import { createAccountReader } from "../../../src/infrastructure/phoenix/account-adapter";
import { fetchMarkets } from "../../../src/infrastructure/phoenix/market-adapter";
import { fetchTraderState } from "../../../src/infrastructure/phoenix/trader-state-adapter";
import { httpRpc } from "../../../src/infrastructure/solana/rpc-adapter";
import { createTradePreparer } from "../../../src/systems/trade-execution";
import { closeLegs } from "../../../src/systems/portfolio";
import { isDemoPair } from "../../../src/systems/demo";
import type { MarketDefinition, OrderIntent, PairRecord, TrackedLeg } from "../../../src/domain/contracts";

export const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const PHX = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const CACHE = "test-results/.e2e-accounts.json";
const CACHE_MS = 10 * 60_000;
/** Crypto only: these markets trade every day, so the journeys also run at weekends. BTC/ETH is left out: it trades on paper. */
const OPEN_PAIRS: [string, string][] = [["SOL", "ETH"], ["BTC", "SOL"], ["ETH", "SOL"], ["SOL", "BTC"]];

/** A wallet that can open `long`/`short` (holds neither, may trade, has collateral and SOL for fees). */
export interface Opener { wallet: string; long: string; short: string }
/** A wallet holding a crypto long and a crypto short that close cleanly in simulation, plus a crypto market it doesn't hold. */
export interface Closer { wallet: string; account: string; long: TrackedLeg; short: TrackedLeg; unheld: TrackedLeg }
/** Either may be missing when no recent Phoenix trader fits right now; the journeys that need it are then skipped. */
export interface Accounts { opener?: Opener; closer?: Closer; /** Backups: active traders often open positions between the search and the test. */ openers?: Opener[] }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const mark = async (s: string) => (await (await fetch(`https://perp-api.phoenix.trade/v1/market/${s}/stats/latest`)).json()).mark_price as number;
const leg = (m: MarketDefinition, lots: bigint): TrackedLeg => ({ symbol: m.symbol, assetId: m.id, lots: String(lots), entry: 1, lotDecimals: m.lotDecimals });

/** A tracked pair over the closer's real positions, as if Outpace had opened it. */
export function seededPair(c: Closer, short: TrackedLeg = c.short): PairRecord {
  return { schemaVersion: 1, id: `e2e-${short.symbol}`, network: "mainnet", walletAddress: c.wallet, accountAddress: c.account, long: c.long, short,
    openingSignature: "1".repeat(64), closingSignatures: [], openedAt: Date.now() - 3_600_000 };
}

export async function findAccounts(): Promise<Accounts> {
  if (existsSync(CACHE)) {
    const c = JSON.parse(readFileSync(CACHE, "utf8"));
    if (Date.now() - c.at < CACHE_MS) return c.accounts;
  }
  const rpc = httpRpc(RPC), phoenix = createPhoenixGateway(RPC), reader = createAccountReader(phoenix, rpc);
  const preparer = createTradePreparer({ phoenix, accounts: reader, rpc });
  try {
    const markets = await fetchMarkets();
    const crypto = new Map(markets.filter((m) => m.tradable && m.category === "crypto").map((m) => [m.id, m]));
    const bySymbol = (s: string) => markets.find((m) => m.symbol === s)!;
    const openers: Opener[] = [];
    let closer: Closer | undefined;
    const seen = new Set<string>();
    for (const s of ["SOL", "ETH", "BTC", "HYPE", "XRP", "DOGE", "SUI"]) {
      const body: any = await (await fetch(`https://perp-api.phoenix.trade/v1/trades/${s}/fills?limit=120`)).json();
      const rows: any[] = Array.isArray(body) ? body : (Object.values(body).find(Array.isArray) as any[]) ?? [];
      for (const sig of [...new Set(rows.filter((x) => /^Place/.test(x.instructionType)).map((x) => x.transactionSignature))].slice(0, 15)) {
        if (openers.length >= 3 && closer) break;
        await sleep(700); // the public RPC rate-limits bursts
        const tx = await rpc<any>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]).catch(() => null);
        for (const ix of tx?.transaction.message.instructions ?? []) {
          const auth: string | null = ix.programId === PHX && ix.accounts?.length >= 10 ? ix.accounts[3] : null;
          if (!auth || seen.has(auth)) continue;
          seen.add(auth);
          const acct = await reader.loadAccount(auth).catch(() => null);
          if (!acct || acct.collateralUsd < 30) continue;
          const [ts, lamports] = await Promise.all([fetchTraderState(auth).catch(() => null), rpc<any>("getBalance", [auth]).then((r) => r.value as number).catch(() => 0)]);
          if (!ts || lamports < 200_000) continue;
          if (openers.length < 3 && ts.canPlaceMarketOrders && ts.canIncreaseRisk && ts.availableCollateralUsd > 30) {
            const pair = OPEN_PAIRS.find(([a, b]) => [a, b].every((x) => !acct.positions.has(bySymbol(x).id) && !(ts.markets.get(x)?.limitOrderMarginUsd)));
            if (pair) openers.push({ wallet: auth, long: pair[0], short: pair[1] });
          }
          // Accounts with many positions are usually bots, whose positions change mid-test.
          if (!closer && ts.canReduceRisk && acct.positions.size <= 30) {
            const held = [...acct.positions].filter(([id]) => crypto.has(id));
            const longs = held.filter(([, v]) => v > 0n), shorts = held.filter(([, v]) => v < 0n);
            const longSymbol = longs.length ? crypto.get(longs[0][0])?.symbol ?? "" : "";
            // The "already held" journey opens long vs unheld: never a paper-trading matchup, which skips the real checks.
            const unheld = [...crypto.values()].find((m) => !acct.positions.has(m.id) && ["SOL", "ETH", "BTC"].includes(m.symbol) && !isDemoPair(longSymbol, m.symbol));
            if (longs.length && shorts.length && unheld) {
              const c: Closer = { wallet: auth, account: acct.tradingAccountAddress,
                long: leg(crypto.get(longs[0][0])!, longs[0][1]), short: leg(crypto.get(shorts[0][0])!, -shorts[0][1]), unheld: leg(unheld, 1n) };
              // Only use it if the close simulates cleanly now (book depth can't take every position).
              const orders = await Promise.all(closeLegs(seededPair(c), acct.positions).map(async (l): Promise<OrderIntent> => {
                const p = await mark(l.symbol);
                return { symbol: l.symbol, assetId: l.assetId, side: l.side, lots: l.lots, limitPrice: l.side === "buy" ? p * 1.01 : p * 0.99, reduceOnly: true };
              }));
              if (await preparer.prepare(auth, orders).then(() => true, () => false)) closer = c;
            }
          }
        }
      }
    }
    const found: Accounts = { opener: openers[0], openers, closer };
    if (openers.length && closer) { // only a complete set is cached, so a partial result is searched again next run
      mkdirSync("test-results", { recursive: true });
      writeFileSync(CACHE, JSON.stringify({ at: Date.now(), accounts: found }));
    }
    return found;
  } finally { phoenix.dispose(); }
}

/** The closer with its tracked legs set to the account's positions right now: active traders change them between runs. */
export async function freshCloser(c: Closer): Promise<Closer> {
  const phoenix = createPhoenixGateway(RPC);
  try {
    const acct = await createAccountReader(phoenix, httpRpc(RPC)).loadAccount(c.wallet);
    const l = acct?.positions.get(c.long.assetId) ?? 0n, s = acct?.positions.get(c.short.assetId) ?? 0n;
    if (!acct || l <= 0n || s >= 0n || acct.positions.has(c.unheld.assetId)) {
      rmSync(CACHE, { force: true }); // look for another account next time
      throw new Error("The test account's positions changed since it was chosen; run again to pick another.");
    }
    return { ...c, long: { ...c.long, lots: String(l) }, short: { ...c.short, lots: String(-s) } };
  } finally { phoenix.dispose(); }
}

/** The first candidate with a pair it holds neither side of right now (traders open positions between runs). */
export async function freshOpener(candidates: Opener[]): Promise<Opener> {
  const phoenix = createPhoenixGateway(RPC);
  try {
    const reader = createAccountReader(phoenix, httpRpc(RPC)), markets = await fetchMarkets();
    const id = (s: string) => markets.find((m) => m.symbol === s)!.id;
    for (const o of candidates) {
      const acct = await reader.loadAccount(o.wallet);
      const pair = acct && OPEN_PAIRS.find(([a, b]) => !acct.positions.has(id(a)) && !acct.positions.has(id(b)));
      if (pair) return { ...o, long: pair[0], short: pair[1] };
    }
    rmSync(CACHE, { force: true });
    throw new Error("Every test account now holds every candidate market; run again to pick others.");
  } finally { phoenix.dispose(); }
}
