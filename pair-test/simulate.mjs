// Atomicity test for a two-order Phoenix pair trade.
// Uses simulateTransaction only (sigVerify off): nothing is signed, sent or saved.
// A public trader account's current state is used as input; its address is never printed.
import { createPhoenixClient, Side, baseLots, quoteLots } from "@ellipsis-labs/rise";
import * as rise from "@ellipsis-labs/rise";
import * as kit from "@solana/kit";
const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const API = "https://perp-api.phoenix.trade";
const PHX = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const [A, B] = [process.env.LEG_A ?? "NVDA", process.env.LEG_B ?? "AMD"];
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function rpc(method, params, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (r.status === 429) { await sleep(2500 * (i + 1)); continue; }
    const j = await r.json(); if (j.error) { if (j.error.code === 429) { await sleep(2500 * (i + 1)); continue; } throw new Error(method + ": " + JSON.stringify(j.error).slice(0, 300)); }
    return j.result;
  }
  throw new Error(method + ": rate limited");
}
const api = async p => { const r = await fetch(API + p); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); };
const decode = b64 => rise.decodeTrader(new Uint8Array(Buffer.from(b64, "base64")));
const entries = p => Array.isArray(p) ? p : p?.entries ? (typeof p.entries === "function" ? [...p.entries()] : p.entries) : Object.entries(p);
const posMap = t => new Map(entries(t.positions).map(e => Array.isArray(e) ? [String(e[0]), BigInt(e[1].baseLotPosition)] : [String(e.key), BigInt(e.value.baseLotPosition)]));
const cb = kit.address("ComputeBudget111111111111111111111111111111");
const cuIx = () => { const d = new Uint8Array(5); d[0] = 2; new DataView(d.buffer).setUint32(1, 1_400_000, true); return { programAddress: cb, data: d }; };

const client = createPhoenixClient({ rpcUrl: RPC, exchangeMetadata: { stream: false } });
try {
  const snap = await client.exchange.ready();
  const markets = await api("/v1/view/exchange/markets"); const list = Array.isArray(markets) ? markets : markets.markets ?? markets.data;
  const meta = s => list.find(m => m.symbol === s);
  const idOf = s => String(meta(s).assetId ?? meta(s).asset_id ?? meta(s).marketId);
  const px = {}; for (const s of [A, B]) px[s] = (await api(`/v1/market/${s}/stats/latest`)).mark_price;
  console.log("pair", A, px[A], "/", B, px[B], "| asset ids", idOf(A), idOf(B));

  async function packet(s, side, units, { limit = null, min } = {}) {
    const p = await client.orderPackets.buildMarketOrderPacket({ symbol: s, side, baseUnits: String(units), priceLimitUsd: limit === null ? null : String(limit) });
    if (min === 0) { p.minBaseLotsToFill = baseLots(0n); p.minQuoteLotsToFill = quoteLots(0n); }
    return p;
  }
  const ixFor = (auth, s, orderPacket) => client.ixs.buildPlaceMarketOrder({ authority: auth, symbol: s, orderPacket, traderPdaIndex: 0, traderSubaccountIndex: 0 });
  async function sim(who, ixs) {
    const msg = kit.pipe(kit.createTransactionMessage({ version: 0 }), m => kit.setTransactionMessageFeePayer(kit.address(who.auth), m),
      m => kit.setTransactionMessageLifetimeUsingBlockhash({ blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n }, m),
      m => kit.appendTransactionMessageInstructions([cuIx(), ...ixs], m));
    const raw = kit.getTransactionEncoder().encode(kit.compileTransaction(msg));
    const r = await rpc("simulateTransaction", [Buffer.from(raw).toString("base64"), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", innerInstructions: false, accounts: { encoding: "base64", addresses: [who.trader] } }]);
    return { ...r.value, slot: r.context.slot, bytes: raw.length };
  }
  async function current(who) { const r = await rpc("getAccountInfo", [who.trader, { encoding: "base64", commitment: "confirmed" }]); return posMap(decode(r.value.data[0])); }

  // Find a usable account from recent public fills.
  async function* candidates() {
    const seen = new Set();
    for (const s of [A, B, "SOL", "BTC"]) {
      const f = await api(`/v1/trades/${s}/fills?limit=60`); const rows = Array.isArray(f) ? f : Object.values(f).find(Array.isArray);
      for (const sig of [...new Set(rows.filter(x => x.instructionType === "PlaceMarketOrder").map(x => x.transactionSignature))].slice(0, 10)) {
        await sleep(700); let tx; try { tx = await rpc("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]); } catch { continue; }
        for (const ix of tx?.transaction.message.instructions ?? []) {
          if (ix.programId !== PHX || !ix.accounts || ix.accounts.length < 10) continue;
          const [auth, trader] = [ix.accounts[3], ix.accounts[4]]; if (seen.has(trader)) continue; seen.add(trader);
          const acc = await rpc("getAccountInfo", [trader, { encoding: "base64", commitment: "confirmed" }]); if (!acc.value) continue;
          let t; try { t = decode(acc.value.data[0]); } catch { continue; }
          if (String(t.authority) === auth && t.traderPdaIndex === 0 && t.traderSubaccountIndex === 0) yield { auth, trader };
        }
      }
    }
  }
  const small = { [A]: process.env.SIZE_A ?? "0.1", [B]: process.env.SIZE_B ?? "0.1" };
  const far = (s, side) => (side === Side.Bid ? px[s] * 0.9 : px[s] * 1.1).toPrecision(4); // price nobody should match
  let who, tried = 0, reasons = {};
  for await (const c of candidates()) {
    tried++; const ixs = [await ixFor(c.auth, A, await packet(A, Side.Bid, small[A])), await ixFor(c.auth, B, await packet(B, Side.Ask, small[B]))];
    let r; try { r = await sim(c, ixs); } catch (e) { reasons[e.message.slice(0, 80)] = 1; continue; }
    if (!r.err) { who = c; break; }
    const k = JSON.stringify(r.err); reasons[k] = (reasons[k] ?? 0) + 1; if (tried >= 25) break;
  }
  console.log("candidate accounts tried:", tried, "| rejected because:", reasons);
  if (!who) { console.log("NO USABLE ACCOUNT: both-fill case not reached"); process.exitCode = 2; }
  else {
    const run = async (name, legs) => {
      await sleep(900); const before = await current(who); const ixs = [];
      for (const [s, side, u, o] of legs) ixs.push(await ixFor(who.auth, s, await packet(s, side, u, o)));
      const r = await sim(who, ixs); const post = r.accounts?.[0]?.data?.[0];
      const after = post ? posMap(decode(post)) : null;
      const d = s => after ? String((after.get(idOf(s)) ?? 0n) - (before.get(idOf(s)) ?? 0n)) : "n/a";
      const why = (r.logs ?? []).filter(l => /IOC|minimum|insufficient|margin|failed|error/i.test(l) && !/consumed/.test(l)).slice(0, 3).map(l => l.slice(0, 200));
      console.log(`\n[${name}] slot ${r.slot} | err ${JSON.stringify(r.err)} | CU ${r.unitsConsumed} | ${r.bytes} bytes\n   simulated position change in lots: ${A} ${d(A)}, ${B} ${d(B)}${r.err ? "  (failed tx: on-chain changes roll back)" : ""}`);
      why.forEach(w => console.log("   log:", w));
      r.delta = after ? [A, B].map(x => (after.get(idOf(x)) ?? 0n) - (before.get(idOf(x)) ?? 0n)) : null;
      return r;
    };
    const buy = (s, o) => [s, Side.Bid, small[s], o], sell = (s, o) => [s, Side.Ask, small[s], o];
    const results = []; const IOC = 24578;
    const check = (name, ok) => { results.push([name, ok]); console.log("   =>", ok === null ? "NOT TESTED" : ok ? "PASS" : "FAIL"); };
    const failedAt = (r, i) => r.err?.InstructionError?.[0] === i; const code = r => r.err?.InstructionError?.[1]?.Custom;
    let r;
    r = await run("1 both fillable, full-fill required", [buy(A), sell(B)]); check("both fill", !r.err && r.delta[0] > 0n && r.delta[1] < 0n);
    r = await run("2 second can't fill, full-fill required", [buy(A), sell(B, { limit: far(B, Side.Ask) })]); check("second unfillable -> whole tx fails", failedAt(r, 2) && code(r) === IOC);
    r = await run("3 first can't fill, full-fill required", [buy(A, { limit: far(A, Side.Bid) }), sell(B)]); check("first unfillable -> whole tx fails", failedAt(r, 1) && code(r) === IOC);
    r = await run("4 CONTROL second can't fill, minimum = 0", [buy(A), sell(B, { limit: far(B, Side.Ask), min: 0 })]); check("control shows one-sided fill", !r.err && r.delta[0] > 0n && r.delta[1] === 0n);
    r = await run("5 CONTROL first can't fill, minimum = 0", [buy(A, { limit: far(A, Side.Bid), min: 0 }), sell(B)]); check("control shows one-sided fill (other side)", !r.err && r.delta[0] === 0n && r.delta[1] < 0n);
    r = await run("6 reverse pair, both fillable", [sell(A), buy(B)]); check("reverse pair fills", !r.err && r.delta[0] < 0n && r.delta[1] > 0n);
    // Partial fill: only counts if the guarded run itself reports 0 < filled < minimum, and the control part-fills too.
    let partial = null;
    for (let t = 0; t < 8 && partial === null; t++) {
      const bk = await api(`/v1/view/orderbook/${B}`); const lvl = Math.min(Math.floor(t / 4), bk.bids.length - 1); // best price first: small enough for the account
      const limit = bk.bids[lvl][0], depth = bk.bids.slice(0, lvl + 1).reduce((x, l) => x + l[1], 0), u = (depth * 1.6).toFixed(2);
      const g = await run(`7.${t + 1} second can only PARTLY fill, full-fill required (size ${u}, limit ${limit})`, [buy(A), [B, Side.Ask, u, { limit }]]);
      const line = (g.logs ?? []).find(l => l.includes("OrderIocMinimumNotMet")) ?? ""; const m = line.match(/Min base: (\d+).*Filled base: (\d+)/);
      const c = await run(`8.${t + 1} CONTROL same order, minimum = 0`, [buy(A), [B, Side.Ask, u, { limit, min: 0 }]]);
      const part = m && BigInt(m[2]) > 0n && BigInt(m[2]) < BigInt(m[1]); const ctl = !c.err && c.delta[0] > 0n && c.delta[1] < 0n && m && -c.delta[1] < BigInt(m[1]);
      console.log("   genuine partial fill in guarded run:", !!part, "| control part-filled:", !!ctl);
      if (part && ctl) partial = failedAt(g, 2) && code(g) === IOC;
    }
    check("partial fill -> whole tx fails", partial);
    r = await run("9 second order too big for the account's margin", [buy(A), [B, Side.Ask, process.env.HUGE ?? "20000", { min: 0 }]]); check("margin problem -> whole tx fails", code(r) === 20481 ? failedAt(r, 2) : null); // any other error is not a margin test
    console.log("\nSUMMARY", A + "/" + B); for (const [n, ok] of results) console.log(" ", ok === null ? "NOT TESTED" : ok ? "PASS" : "FAIL", "-", n);
    if (results.some(x => x[1] === false)) process.exitCode = 1;
  }
} finally { client.dispose(); }
