// "Close both" test. simulateTransaction only: nothing is signed, sent or saved.
// Uses the public state of an account that already holds 2+ positions; its address is never printed.
import { createPhoenixClient, Side, baseLots, quoteLots, OrderFlags } from "@ellipsis-labs/rise";
import * as rise from "@ellipsis-labs/rise";
import * as kit from "@solana/kit";
const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const API = "https://perp-api.phoenix.trade", PHX = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const ACCOUNTS = Number(process.env.ACCOUNTS ?? 2), MAX_USD = Number(process.env.MAX_USD ?? 20000);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function rpc(method, params) {
  for (let i = 0; i < 7; i++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (r.status === 429) { await sleep(2500 * (i + 1)); continue; }
    const j = await r.json(); if (j.error?.code === 429) { await sleep(2500 * (i + 1)); continue; }
    if (j.error) throw new Error(method + ": " + JSON.stringify(j.error).slice(0, 200)); return j.result;
  }
  throw new Error(method + ": rate limited");
}
const api = async p => { const r = await fetch(API + p); if (!r.ok) throw new Error(p.split("?")[0] + " " + r.status); return r.json(); };
const decode = b64 => rise.decodeTrader(new Uint8Array(Buffer.from(b64, "base64")));
const entries = p => Array.isArray(p) ? p : typeof p?.entries === "function" ? [...p.entries()] : p?.entries ?? Object.entries(p);
const posMap = t => new Map(entries(t.positions).map(e => Array.isArray(e) ? [String(e[0]), BigInt(e[1].baseLotPosition)] : [String(e.key), BigInt(e.value.baseLotPosition)]).filter(([, v]) => v !== 0n));
const abs = x => (x < 0n ? -x : x), cb = kit.address("ComputeBudget111111111111111111111111111111");
const cuIx = () => { const d = new Uint8Array(5); d[0] = 2; new DataView(d.buffer).setUint32(1, 1_400_000, true); return { programAddress: cb, data: d }; };
const client = createPhoenixClient({ rpcUrl: RPC, exchangeMetadata: { stream: false } });
const tally = {};
try {
  await client.exchange.ready();
  const mk = await api("/v1/view/exchange/markets"), list = Array.isArray(mk) ? mk : mk.markets ?? mk.data;
  console.log("market fields:", Object.keys(list[0]).join(", ").slice(0, 600));
  const byId = new Map(list.map(m => [String(m.assetId ?? m.asset_id ?? m.marketId), m]));
  const px = new Map(); const price = async s => { if (!px.has(s)) px.set(s, (await api(`/v1/market/${s}/stats/latest`)).mark_price); return px.get(s); };
  const lotsPerUnit = new Map(); const lpu = async s => { if (!lotsPerUnit.has(s)) { const p = await client.orderPackets.buildMarketOrderPacket({ symbol: s, side: Side.Bid, baseUnits: "1000" }); lotsPerUnit.set(s, Number(p.numBaseLots) / 1000); } return lotsPerUnit.get(s); };
  const fresh = async w => posMap(decode((await rpc("getAccountInfo", [w.trader, { encoding: "base64", commitment: "confirmed" }])).value.data[0]));
  async function order(w, id, lots, side, { far = false, min = lots, reduceOnly = true } = {}) {
    const s = byId.get(id).symbol, m = await price(s);
    // Normal closes allow 1% slippage; "far" uses a price nobody should match.
    const lim = side === Side.Ask ? m * (far ? 1.1 : 0.99) : m * (far ? 0.9 : 1.01);
    const p = await client.orderPackets.buildMarketOrderPacket({ symbol: s, side, baseUnits: "1000", priceLimitUsd: lim.toPrecision(5), orderFlags: reduceOnly ? OrderFlags.ReduceOnly : OrderFlags.None });
    p.numBaseLots = baseLots(lots); p.minBaseLotsToFill = baseLots(min); p.minQuoteLotsToFill = quoteLots(min === 0n ? 0n : 1n);
    return client.ixs.buildPlaceMarketOrder({ authority: w.auth, symbol: s, orderPacket: p, traderPdaIndex: 0, traderSubaccountIndex: 0 });
  }
  async function sim(w, ixs) {
    const msg = kit.pipe(kit.createTransactionMessage({ version: 0 }), m => kit.setTransactionMessageFeePayer(kit.address(w.auth), m),
      m => kit.setTransactionMessageLifetimeUsingBlockhash({ blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n }, m), m => kit.appendTransactionMessageInstructions([cuIx(), ...ixs], m));
    const raw = kit.getTransactionEncoder().encode(kit.compileTransaction(msg));
    const r = await rpc("simulateTransaction", [Buffer.from(raw).toString("base64"), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses: [w.trader] } }]);
    const d = r.value.accounts?.[0]?.data?.[0]; return { ...r.value, bytes: raw.length, after: d && !r.value.err ? posMap(decode(d)) : null };
  }
  async function* holders() {
    const seen = new Set(), syms = ["NVDA", "SOL", "ETH", "AMD", "BTC", "TSLA", "GOLD", "HYPE", "WTIOIL", "SPY", "MU", "INTC"];
    for (const s of syms) {
      let f; try { f = await api(`/v1/trades/${s}/fills?limit=150`); } catch { continue; }
      const rows = Array.isArray(f) ? f : Object.values(f).find(Array.isArray) ?? [];
      for (const sig of [...new Set(rows.filter(x => /^Place/.test(x.instructionType)).map(x => x.transactionSignature))].slice(0, 12)) {
        await sleep(650); let tx; try { tx = await rpc("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]); } catch { continue; }
        for (const ix of tx?.transaction.message.instructions ?? []) {
          if (ix.programId !== PHX || (ix.accounts?.length ?? 0) < 10) continue;
          const [auth, trader] = [ix.accounts[3], ix.accounts[4]]; if (seen.has(trader)) continue; seen.add(trader);
          let t; try { t = decode((await rpc("getAccountInfo", [trader, { encoding: "base64", commitment: "confirmed" }])).value.data[0]); } catch { continue; }
          if (String(t.authority) !== auth || t.traderPdaIndex || t.traderSubaccountIndex) continue;
          const ok = [];
          for (const [id, lots] of posMap(t)) { const m = byId.get(id); if (!m) continue; try { const usd = Number(abs(lots)) / await lpu(m.symbol) * await price(m.symbol); if (usd > 1 && usd < MAX_USD && abs(lots) >= 2n) ok.push([id, lots, usd]); } catch {} }
          if (ok.length >= 2) yield { auth, trader, ok, scanned: seen.size };
        }
      }
    }
  }
  const note = (n, ok, extra = "") => { (tally[n] ??= []).push(ok); console.log(`  ${ok === null ? "NOT TESTED" : ok ? "PASS" : "FAIL"} - ${n}${extra ? " | " + extra : ""}`); };
  const show = r => `err ${JSON.stringify(r.err)} CU ${r.unitsConsumed}` + (r.err ? " " + ((r.logs ?? []).find(l => /Program log: [A-Z][A-Za-z]+: /.test(l)) ?? "").replace("Program log: ", "").slice(0, 130) : "");
  let done = 0;
  for await (const w of holders()) {
    const longs = w.ok.filter(x => x[1] > 0n), shorts = w.ok.filter(x => x[1] < 0n);
    const pair = longs.length && shorts.length ? [longs[0], shorts[0]] : w.ok.slice(0, 2), [a, b] = pair.map(x => x[0]);
    const before = await fresh(w); let pa = before.get(a), pb = before.get(b); if (!pa || !pb) continue;
    const S = x => (x > 0n ? Side.Ask : Side.Bid), name = `${byId.get(a).symbol} ${pa > 0n ? "long" : "short"} + ${byId.get(b).symbol} ${pb > 0n ? "long" : "short"}`;
    // Account must be able to do the basic close first, otherwise it tells us nothing about the failure cases.
    let r = await sim(w, [await order(w, a, abs(pa), S(pa)), await order(w, b, abs(pb), S(pb))]);
    if (r.err) { console.log("skipped one account:", name, show(r)); if (++w.skips > 5) break; continue; }
    console.log(`\n### account ${++done} (${w.scanned} scanned): ${name}`);
    note("close both completely", !r.after.get(a) && !r.after.get(b), show(r) + ` ${r.bytes} bytes`); await sleep(700);
    r = await sim(w, [await order(w, a, abs(pa), S(pa)), await order(w, b, abs(pb), S(pb), { far: true })]); note("second can't close -> whole tx fails", r.err?.InstructionError?.[0] === 2, show(r)); await sleep(700);
    r = await sim(w, [await order(w, a, abs(pa), S(pa), { far: true }), await order(w, b, abs(pb), S(pb))]); note("first can't close -> whole tx fails", r.err?.InstructionError?.[0] === 1, show(r)); await sleep(700);
    r = await sim(w, [await order(w, a, abs(pa), S(pa)), await order(w, b, abs(pb), S(pb), { far: true, min: 0n })]); note("CONTROL minimum=0 leaves one side open", !r.err && !r.after.get(a) && r.after.get(b) === pb, show(r)); await sleep(700);
    const ha = abs(pa) / 2n, hb = abs(pb) / 2n;
    r = await sim(w, [await order(w, a, ha, S(pa)), await order(w, b, hb, S(pb))]); note("close only part of each side", !r.err && abs(r.after.get(a) ?? 0n) === abs(pa) - ha && abs(r.after.get(b) ?? 0n) === abs(pb) - hb, show(r)); await sleep(700);
    r = await sim(w, [await order(w, a, abs(pa) * 2n, S(pa)), await order(w, b, abs(pb), S(pb))]); console.log("  INFO reduce-only, 2x too big, full fill required:", show(r), r.after ? `left ${r.after.get(a) ?? 0n}` : ""); note("too-big reduce-only close never flips the position", r.err ? true : !r.after.get(a)); await sleep(700);
    r = await sim(w, [await order(w, a, abs(pa) * 2n, S(pa), { min: 0n })]); console.log("  INFO reduce-only, 2x too big, minimum=0:", show(r), r.after ? `left ${r.after.get(a) ?? 0n}` : ""); note("same with minimum=0 never flips", r.err ? true : !r.after.get(a)); await sleep(700);
    r = await sim(w, [await order(w, a, abs(pa) * 2n, S(pa), { reduceOnly: false })]); note("CONTROL without reduce-only it DOES flip", r.err ? null : (r.after.get(a) ?? 0n) === -pa, show(r)); await sleep(700);
    // One side already gone: close A first, then try "close both" in the same simulation.
    r = await sim(w, [await order(w, a, abs(pa), S(pa)), await order(w, a, abs(pa), S(pa)), await order(w, b, abs(pb), S(pb))]); console.log("  INFO side A already gone, then close both:", show(r)); note("one side gone -> never opens a new position", r.err ? true : !r.after.get(a)); await sleep(700);
    r = await sim(w, [await order(w, b, abs(pb), S(pb))]); note("can close just the remaining side", !r.err && !r.after.get(b), show(r));
    if (done >= ACCOUNTS) break;
  }
  console.log("\nSUMMARY across", done, "account(s)"); for (const [n, v] of Object.entries(tally)) console.log(`  ${v.filter(x => x === true).length} pass, ${v.filter(x => x === false).length} fail, ${v.filter(x => x === null).length} not tested - ${n}`);
  if (!done || Object.values(tally).flat().includes(false)) process.exitCode = 1;
} finally { client.dispose(); }
