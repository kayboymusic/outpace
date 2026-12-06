// A simulated chain for the signing journeys. Everything the app reads comes from mainnet through the real RPC proxy,
// except three things this file fakes:
//  - the wallet: it "signs" by writing random bytes where the signature goes, so nothing it returns is valid on-chain;
//  - sendTransaction: never forwarded. The sent bytes are simulated instead, and that result becomes the new account state;
//  - getSignatureStatuses / getAccountInfo for the trader account: answered from that simulated state.
import type { Page, Route } from "@playwright/test";
import { fromBase64, toBase58 } from "../../../src/infrastructure/solana/transaction-builder";
import type { PairRecord } from "../../../src/domain/contracts";

export interface FakeChain {
  /** Every sendTransaction the app made, in order (signature of each). */
  sends: string[];
  /** While true, sent transactions stay unconfirmed. */
  hold: boolean;
  /** Requests this fake can't answer faithfully. A journey must end with none. */
  errors: string[];
}

export async function installFakeChain(page: Page): Promise<FakeChain> {
  const chain: FakeChain = { sends: [], hold: false, errors: [] };
  const landed = new Set<string>();
  const state = new Map<string, unknown>(); // trader address → account after the simulated trades
  let trader: string | undefined;
  const reply = (route: Route, id: unknown, body: object) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id, ...body }) });
  /** Ask the real RPC directly. Retries transport errors and rate limits, which say nothing about the trade itself. */
  const forward = async (route: Route, method: string, params: unknown[]) => {
    let last: { result?: any; error?: any } = {};
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1_500 * attempt));
      // Plain fetch, not route.fetch: these answers must survive the page reloading mid-request.
      const r = await fetch(route.request().url(), { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).catch(() => null);
      last = r?.ok ? await r.json() : { error: { message: `HTTP ${r?.status ?? "failed"}` } };
      if (!last.error) return last;
    }
    return last;
  };

  await page.route("**/api/rpc", async (route) => {
    const { id, method, params } = route.request().postDataJSON() as { id: unknown; method: string; params: any[] };
    if (method === "simulateTransaction") {
      trader ??= params[1]?.accounts?.addresses?.[0];
      if (trader && state.has(trader)) { chain.errors.push("simulated against state only this test knows about"); return route.abort(); }
      return route.continue();
    }
    if (method === "sendTransaction") {
      const bytes = fromBase64(params[0]);
      const signature = toBase58(bytes.slice(1, 65));
      chain.sends.push(signature);
      if (landed.has(signature)) return reply(route, id, { result: signature }); // identical resend: no new effect
      if (!trader) { chain.errors.push("send before any simulation"); return route.abort(); }
      const sim = await forward(route, "simulateTransaction", [params[0], {
        encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses: [trader] } }]);
      if (sim.error || sim.result?.value?.err) {
        chain.errors.push(`the sent transaction failed simulation: ${JSON.stringify(sim.error ?? sim.result.value.err)}`);
        return reply(route, id, { error: { code: -32002, message: "Transaction simulation failed" } });
      }
      state.set(trader, sim.result.value.accounts[0]);
      landed.add(signature);
      return reply(route, id, { result: signature });
    }
    if (method === "getSignatureStatuses") {
      const value = (params[0] as string[]).map((s) => landed.has(s) && !chain.hold ? { slot: 1, confirmations: null, err: null, confirmationStatus: "confirmed" } : null);
      return reply(route, id, { result: { context: { slot: 1 }, value } });
    }
    if (method === "getAccountInfo" && state.has(params[0])) return reply(route, id, { result: { context: { slot: 1 }, value: state.get(params[0]) } });
    if (method === "getMultipleAccounts" && trader && state.has(trader) && (params[0] as string[]).includes(trader)) {
      chain.errors.push("getMultipleAccounts on the trader account isn't faked");
      return route.abort();
    }
    return route.continue();
  });
  return chain;
}

export type WalletMode = "sign" | "reject";

/** A Wallet Standard wallet for `address`. Switch account with `window.__wallet.switchTo(address)`. */
export async function installWallet(page: Page, address: string, mode: WalletMode = "sign") {
  await page.addInitScript(({ address, mode }) => {
    const listeners = new Set<(p: unknown) => void>();
    const make = (a: string) => ({ address: a, publicKey: new Uint8Array(32), chains: ["solana:mainnet"], features: ["solana:signTransaction"] });
    const w: any = (window as any).__wallet = { mode, signs: 0, connects: 0, account: make(address),
      switchTo(a: string) { w.account = make(a); wallet.accounts = [w.account]; listeners.forEach((l) => l({ accounts: [w.account] })); } };
    const wallet: any = {
      version: "1.0.0", name: "Test Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Crect width='8' height='8'/%3E%3C/svg%3E",
      chains: ["solana:mainnet"], accounts: [],
      features: {
        // Like MetaMask, connect ignores `silent` (it would prompt), so the app must never call it unprompted.
        "standard:connect": { version: "1.0.0", connect: async () => {
          w.connects++;
          localStorage.setItem("test-wallet:approved", "1");
          wallet.accounts = [w.account]; return { accounts: wallet.accounts };
        } },
        "standard:events": { version: "1.0.0", on: (_: string, l: (p: unknown) => void) => { listeners.add(l); return () => listeners.delete(l); } },
        "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: [0], signTransaction: async (...inputs: { transaction: Uint8Array }[]) => {
          w.signs++;
          await new Promise((r) => setTimeout(r, 400)); // like a person pressing Approve
          if (w.mode === "reject") throw new Error("User rejected the request");
          return inputs.map((i) => { const t = new Uint8Array(i.transaction); crypto.getRandomValues(t.subarray(1, 65)); return { signedTransaction: t }; });
        } },
      },
    };
    window.addEventListener("wallet-standard:app-ready", (e: any) => e.detail.register(wallet));
    // Also like MetaMask: once this site is approved, the wallet restores its session shortly after loading and announces it.
    if (localStorage.getItem("test-wallet:approved")) setTimeout(() => { wallet.accounts = [w.account]; listeners.forEach((l) => l({ accounts: wallet.accounts })); }, 300);
  }, { address, mode });
}

/** Seed this browser's saved pairs, in the app's storage format, before the page loads. */
export async function seedPairs(page: Page, wallet: string, account: string, pairs: PairRecord[]) {
  await page.addInitScript(({ key, value }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
    { key: `outpace:v1:mainnet:${wallet}:${account}:pairs`, value: JSON.stringify(pairs) });
}

export const signCount = (page: Page) => page.evaluate(() => (window as any).__wallet.signs as number);
/** Times the app called the wallet's connect on this page; each would be a prompt in a real wallet. */
export const connectCount = (page: Page) => page.evaluate(() => (window as any).__wallet.connects as number);
