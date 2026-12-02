import { useCallback, useEffect, useMemo, useState } from "react";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { GapChart } from "./components/GapChart";
import { MarketWord } from "./components/MarketWord";
import { getCandles, getMarkets, type Candle, type Market, type Range } from "./lib/data";
import { STALE_MS, useLive } from "./lib/live";
import {
  closeLegs, estimateFill, fundingPerDay, imbalance, lotsToUnits, MAX_IMBALANCE, MAX_USD_PER_SIDE, MIN_USD_PER_SIDE,
  overlapping, pairState, usdToLots, type Pair, type PairState,
} from "./lib/rules";
import { canSave, loadPairs, loadPending, savePairs, savePending, type Pending } from "./lib/store";
import { checkOutcome, createTrading, httpRpc, sendAndConfirm, signatureOf, TradeError, type Account, type Order } from "./lib/trading";
import { connect, disconnect, onAccountsChange, signTransaction, watchWallets } from "./lib/wallet";

const RPC_URL = new URL("/api/rpc", location.origin).href;
const rpc = httpRpc(RPC_URL);
const RANGES: { id: Range; label: string }[] = [{ id: "1D", label: "last day" }, { id: "7D", label: "last 7 days" }, { id: "30D", label: "last 30 days" }];
const SLIPPAGE = [0.0025, 0.005, 0.01];
const usd = (n: number, d = 2) => (n < 0 ? "−" : "") + "$" + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const units = (n: number) => n.toLocaleString(undefined, { maximumSignificantDigits: 6 });
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
type Step = "idle" | "checking" | "signing" | "sending";

export function App() {
  const trading = useMemo(() => createTrading(rpc, RPC_URL), []);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [loadError, setLoadError] = useState("");
  const [buy, setBuy] = useState("NVDA");
  const [sell, setSell] = useState("AMD");
  const [amount, setAmount] = useState("100");
  const [range, setRange] = useState<Range>("7D");
  const [slippage, setSlippage] = useState(0.005);
  const [candles, setCandles] = useState<{ key: string; a: Candle[]; b: Candle[] } | null>(null);

  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [phoenix, setPhoenix] = useState<Account | null | undefined>(undefined); // undefined = not loaded yet
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [busyPair, setBusyPair] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "done" | "info"; text: string } | null>(null);
  const address = account?.address ?? "";

  useEffect(() => watchWallets(setWallets), []);
  useEffect(() => () => trading.dispose(), [trading]);
  useEffect(() => {
    let live = true, t: ReturnType<typeof setTimeout>;
    const load = () => getMarkets().then((m) => { if (live) { setMarkets(m); setLoadError(""); } })
      .catch((e) => { if (live) { setLoadError(e.message); t = setTimeout(load, 10_000); } }); // keep trying in the background
    load();
    return () => { live = false; clearTimeout(t); };
  }, []);

  const mBuy = markets.find((m) => m.symbol === buy), mSell = markets.find((m) => m.symbol === sell);

  // Chart history
  useEffect(() => {
    if (!buy || !sell) return;
    let live = true; const key = `${buy}/${sell}/${range}`;
    Promise.all([getCandles(buy, range), getCandles(sell, range)]).then(([a, b]) => live && setCandles({ key, a, b })).catch(() => live && setCandles({ key, a: [], b: [] }));
    return () => { live = false; };
  }, [buy, sell, range]);

  // Live books for the chosen markets; live prices for those and every open pair
  const live = useLive([buy, sell], [buy, sell, ...pairs.flatMap((p) => [p.long.symbol, p.short.symbol])]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 2_000); return () => clearInterval(t); }, []);
  const books = live.books, stats = live.stats;

  // Wallet account and saved pairs
  const refreshAccount = useCallback(async () => {
    if (!address) return;
    try { setPhoenix(await trading.loadAccount(address)); } catch { /* keep last known state; next poll retries */ }
  }, [address, trading]);
  useEffect(() => {
    setPhoenix(undefined);
    if (!address) { setPairs([]); setPending(null); return; }
    setPairs(loadPairs(address)); setPending(loadPending(address));
    refreshAccount(); const t = setInterval(refreshAccount, 15_000);
    return () => clearInterval(t);
  }, [address, refreshAccount]);
  useEffect(() => (wallet ? onAccountsChange(wallet, (a) => setAccount(a[0] ?? null)) : undefined), [wallet]);

  // Finish any trade that was sent but not yet confirmed (including after a reload)
  const finish = useCallback(async (p: Pending, outcome: Awaited<ReturnType<typeof checkOutcome>>) => {
    if (outcome.status === "unknown") return false;
    if (outcome.status === "confirmed") {
      const next = p.kind === "open" ? [...loadPairs(address).filter((x) => x.id !== p.pair.id), p.pair] : loadPairs(address);
      savePairs(address, next); setPairs(next);
      setMessage({ tone: "done", text: p.kind === "open" ? `Pair opened: bought ${p.pair.long.symbol}, sold ${p.pair.short.symbol}.` : `Closed ${p.pair.long.symbol} / ${p.pair.short.symbol}.` });
    } else {
      setMessage({ tone: "error", text: outcome.status === "expired" ? "The trade expired before it reached Solana. Nothing was traded." : `${outcome.message} Nothing was traded.` });
    }
    savePending(address, null); setPending(null); refreshAccount();
    return true;
  }, [address, refreshAccount]);
  useEffect(() => {
    if (!pending || step !== "idle") return;
    let live = true;
    const poll = async () => { if (live && !(await finish(pending, await checkOutcome(rpc, pending.signature, pending.lastValidBlockHeight))) && live) t = setTimeout(poll, 5_000); };
    let t = setTimeout(poll, 1_000);
    return () => { live = false; clearTimeout(t); };
  }, [pending, step, finish]);

  // Quote
  const n = Number(amount);
  const quote = useMemo(() => {
    if (!mBuy || !mSell) return null;
    const bBook = books[buy], sBook = books[sell];
    if (!bBook?.asks[0] || !sBook?.bids[0]) return { error: live.connected ? "Waiting for prices…" : "Connecting to Phoenix for live prices…" };
    if (now - Math.min(bBook.at, sBook.at) > STALE_MS) return { error: "Prices are out of date, so trading is paused until they refresh." };
    if (!(n >= MIN_USD_PER_SIDE)) return { error: `Enter at least ${usd(MIN_USD_PER_SIDE, 0)} for each side.` };
    if (n > MAX_USD_PER_SIDE) return { error: `This beta is limited to ${usd(MAX_USD_PER_SIDE, 0)} for each side.` };
    const buyLots = usdToLots(n, bBook.asks[0][0], mBuy.lotDecimals), sellLots = usdToLots(n, sBook.bids[0][0], mSell.lotDecimals);
    if (buyLots <= 0n || sellLots <= 0n) return { error: "That amount is smaller than one tradable unit in one of these markets." };
    const fb = estimateFill(bBook, "buy", lotsToUnits(buyLots, mBuy.lotDecimals), slippage);
    const fs = estimateFill(sBook, "sell", lotsToUnits(sellLots, mSell.lotDecimals), slippage);
    if (!fb.ok || !fs.ok) return { error: `There isn't enough ${!fb.ok ? buy : sell} on offer within your price limit. Try a smaller amount or a wider limit.` };
    const buyUsd = lotsToUnits(buyLots, mBuy.lotDecimals) * fb.avg, sellUsd = lotsToUnits(sellLots, mSell.lotDecimals) * fs.avg;
    const off = imbalance(buyUsd, sellUsd);
    if (off > MAX_IMBALANCE) return { error: "The two sides can't be sized evenly at this amount. Try a larger amount." };
    return {
      buyLots, sellLots, fb, fs, buyUsd, sellUsd, off,
      fees: buyUsd * mBuy.takerFee + sellUsd * mSell.takerFee,
      funding: stats[buy] && stats[sell] ? fundingPerDay(buyUsd, sellUsd, stats[buy].fundingYear, stats[sell].fundingYear) : null,
    };
  }, [mBuy, mSell, books, buy, sell, n, slippage, stats, now, live.connected]);
  const ready = quote && !("error" in quote) ? quote : null;
  const clash = phoenix ? overlapping([mBuy?.assetId ?? "", mSell?.assetId ?? ""], phoenix.positions) : [];

  async function run(kind: "open" | "close", pair: Pair, orders: Order[]) {
    if (!wallet || !account) return;
    if (!canSave()) { setMessage({ tone: "error", text: "This browser won't let the app save your pairs, so trading is turned off. Turn off private browsing or allow site storage." }); return; }
    setMessage(null); setStep("checking");
    try {
      const prepared = await trading.prepare(account.address, orders);
      setStep("signing");
      const signed = await signTransaction(wallet, account, prepared.transaction);
      const signature = signatureOf(signed);
      const p: Pending = { kind, signature, lastValidBlockHeight: prepared.lastValidBlockHeight, pair: kind === "open" ? { ...pair, signature } : pair, sentAt: Date.now() };
      if (!savePending(account.address, p)) throw new TradeError("This browser couldn't save the trade before sending, so it wasn't sent.");
      setPending(p); setStep("sending");
      const outcome = await sendAndConfirm(rpc, signed, signature, prepared.lastValidBlockHeight);
      if (!(await finish(p, outcome))) setMessage({ tone: "info", text: "Solana hasn't confirmed this trade yet. This page keeps checking. Don't trade these markets again until it does." });
    } catch (e: any) {
      const rejected = /reject|denied|cancel/i.test(e?.message ?? "");
      setMessage({ tone: "error", text: e instanceof TradeError ? `${e.message} Nothing was traded.` : rejected ? "You cancelled in your wallet. Nothing was traded." : "Something went wrong before the trade was sent. Nothing was traded." });
    } finally { setStep("idle"); setBusyPair(null); }
  }

  function open() {
    if (!ready || !mBuy || !mSell || !account) return;
    const id = crypto.randomUUID();
    const pair: Pair = {
      id, wallet: account.address, openedAt: Date.now(), signature: "",
      long: { symbol: buy, assetId: mBuy.assetId, lots: String(ready.buyLots), entry: ready.fb.avg, lotDecimals: mBuy.lotDecimals },
      short: { symbol: sell, assetId: mSell.assetId, lots: String(ready.sellLots), entry: ready.fs.avg, lotDecimals: mSell.lotDecimals },
    };
    run("open", pair, [
      { symbol: buy, assetId: mBuy.assetId, dir: "buy", lots: ready.buyLots, limit: ready.fb.limit, reduceOnly: false },
      { symbol: sell, assetId: mSell.assetId, dir: "sell", lots: ready.sellLots, limit: ready.fs.limit, reduceOnly: false },
    ]);
  }

  function close(pair: Pair) {
    if (!phoenix) return;
    const legs = closeLegs(pair, phoenix.positions);
    if (!legs.length) return;
    const orders: Order[] = legs.map((l) => {
      const mark = stats[l.symbol]?.mark ?? 0; // the button stays disabled until every price has arrived
      return { ...l, limit: l.dir === "buy" ? mark * (1 + 0.01) : mark * (1 - 0.01), reduceOnly: true };
    });
    setBusyPair(pair.id);
    run("close", pair, orders);
  }

  function forget(pair: Pair) {
    const next = pairs.filter((p) => p.id !== pair.id);
    savePairs(address, next); setPairs(next);
  }

  async function connectTo(w: Wallet) {
    setMessage(null);
    try { const a = await connect(w); setWallet(w); setAccount(a); }
    catch { setMessage({ tone: "error", text: `${w.name} didn't connect. Open it and try again.` }); }
  }

  const busy = step !== "idle" || !!pending;
  const blocked = !ready ? null
    : !account ? null
    : phoenix === undefined ? "Checking your Phoenix account…"
    : phoenix === null ? "no-account"
    : clash.length ? `You already hold ${clash.map((id) => markets.find((m) => m.assetId === id)?.symbol).join(" and ")}. This app only opens pairs in markets you don't already hold, so the two can't get mixed up.`
    : null;
  const label = step === "checking" ? "Checking the trade…" : step === "signing" ? "Approve in your wallet" : step === "sending" ? "Sending to Solana…"
    : pending ? "Waiting for the last trade" : `Buy ${buy}, sell ${sell}`;
  const afterHours = [mBuy, mSell].filter((m) => m?.afterHours).map((m) => m!.symbol);

  return (
    <div className="page">
      <header className="top">
        <a className="brand" href="/" aria-label="Outpace home"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 22 13 13l5 4 9-10" /><path className="b" d="M5 26h22" /></svg>Outpace</a>
        {account ? (
          <div className="who">
            <span title={account.address}>{short(account.address)}</span>
            <button className="quiet" onClick={() => { if (wallet) disconnect(wallet).catch(() => {}); setWallet(null); setAccount(null); }}>Disconnect</button>
          </div>
        ) : null}
      </header>

      <main>
        <section className="compose" aria-labelledby="thesis">
          <h1 id="thesis" aria-label={`I think ${buy} will beat ${sell}`}>
            I think{" "}
            <MarketWord label="Market you buy" tone="buy" value={buy} markets={markets} disabledSymbol={sell} onChange={setBuy} />{" "}
            will beat{" "}
            <MarketWord label="Market you sell" tone="sell" value={sell} markets={markets} disabledSymbol={buy} onChange={setSell} />
          </h1>
          <p className="sub">
            Buy {mBuy?.name ?? buy}, sell {mSell?.name ?? sell}, in one signature. You make money if {buy} does better than {sell}, whichever way the market moves.
          </p>
          {loadError && !markets.length && <p className="msg error" role="alert">{loadError}. Trying again every few seconds.</p>}
        </section>

        <section className="history" aria-label="Price history">
          <div className="range" role="group" aria-label="Chart range">
            {RANGES.map((r) => <button key={r.id} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.id}</button>)}
          </div>
          {candles && candles.key === `${buy}/${sell}/${range}` ? (
            <GapChart buy={buy} sell={sell} a={candles.a} b={candles.b} rangeLabel={RANGES.find((r) => r.id === range)!.label} />
          ) : <div className="chart-empty">Loading price history…</div>}
        </section>

        <section className="ticket" aria-labelledby="ticket-title">
          <h2 id="ticket-title">Your trade</h2>
          <div className="ticket-grid">
            <div className="inputs">
              <label className="field">
                <span>Amount on each side</span>
                <span className="money"><span aria-hidden="true">$</span>
                  <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-describedby="amount-help" />
                </span>
                <small id="amount-help">From {usd(MIN_USD_PER_SIDE, 0)} to {usd(MAX_USD_PER_SIDE, 0)} while this app is in beta. Your total exposure is twice this.</small>
              </label>
              <fieldset className="field">
                <legend>Price limit</legend>
                <div className="segmented">
                  {SLIPPAGE.map((s) => <button key={s} type="button" aria-pressed={slippage === s} onClick={() => setSlippage(s)}>{(s * 100).toFixed(s < 0.005 ? 2 : 1)}%</button>)}
                </div>
                <small>If either side would fill at a worse price than this, nothing is traded.</small>
              </fieldset>
            </div>

            <div className="summary">
              {quote && "error" in quote ? <p className="msg info">{quote.error}</p> : ready && mBuy && mSell ? (
                <dl>
                  <div><dt><i className="key key-buy" />Buy {buy}</dt><dd>{units(lotsToUnits(ready.buyLots, mBuy.lotDecimals))} {buy} at about {usd(ready.fb.avg, ready.fb.avg < 1 ? 5 : 2)}<small>{usd(ready.buyUsd)}, no higher than {usd(ready.fb.limit, ready.fb.limit < 1 ? 5 : 2)}</small></dd></div>
                  <div><dt><i className="key key-sell" />Sell {sell}</dt><dd>{units(lotsToUnits(ready.sellLots, mSell.lotDecimals))} {sell} at about {usd(ready.fs.avg, ready.fs.avg < 1 ? 5 : 2)}<small>{usd(ready.sellUsd)}, no lower than {usd(ready.fs.limit, ready.fs.limit < 1 ? 5 : 2)}</small></dd></div>
                  <div><dt>Trading fees to open</dt><dd>{usd(ready.fees)}<small>About the same again to close</small></dd></div>
                  <div><dt>Funding</dt><dd>{ready.funding === null ? "Loading…" : Math.abs(ready.funding) < 0.005 ? "About $0.00 a day" : ready.funding > 0 ? `You pay about ${usd(ready.funding)} a day` : `You receive about ${usd(-ready.funding)} a day`}<small>At today's rates, which change every hour</small></dd></div>
                </dl>
              ) : <p className="msg info">Loading markets…</p>}

              {afterHours.length > 0 && <p className="msg info">{afterHours.join(" and ")} {afterHours.length > 1 ? "are" : "is"} trading outside regular market hours. Prices can move faster and fewer orders are on offer.</p>}
              {blocked === "no-account" ? (
                <p className="msg info">This wallet doesn't have a Phoenix account yet. Set one up and add collateral at <a href="https://phoenix.trade" target="_blank" rel="noreferrer">phoenix.trade</a>, then come back.</p>
              ) : blocked ? <p className="msg info">{blocked}</p> : null}
              {account && phoenix && (phoenix.collateralUsd > 0
                ? <p className="collateral">USDC collateral in Phoenix: {usd(phoenix.collateralUsd)}</p>
                : <p className="msg info">Your Phoenix account has no USDC collateral. Add some at <a href="https://phoenix.trade" target="_blank" rel="noreferrer">phoenix.trade</a> before trading.</p>)}

              {!account ? (
                <div className="connect">
                  {wallets.length ? wallets.map((w) => (
                    <button key={w.name} className="primary" onClick={() => connectTo(w)}><img src={w.icon} alt="" width={20} height={20} />Connect {w.name}</button>
                  )) : <p className="msg info">No Solana wallet found. On a computer, install Phantom or Solflare. On a phone, open this page in your wallet app's browser.</p>}
                </div>
              ) : (
                <button className="primary go" disabled={!ready || !!blocked || busy} onClick={open} aria-busy={step !== "idle"}>{label}</button>
              )}
              {message && <p className={`msg ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
              <p className="fine">Before your wallet opens, the app simulates the trade. Phoenix then fills both sides together or neither. Each side can still be liquidated on its own later.</p>
            </div>
          </div>
        </section>

        {account && (pairs.length > 0 || pending) && (
          <section className="pairs" aria-labelledby="pairs-title">
            <h2 id="pairs-title">Your pairs</h2>
            {pending && <p className="msg info" role="status">{pending.kind === "open" ? "Opening" : "Closing"} {pending.pair.long.symbol} / {pending.pair.short.symbol}. Waiting for Solana to confirm…</p>}
            <ul>
              {pairs.map((p) => {
                const state: PairState | "loading" = phoenix ? pairState(p, phoenix.positions) : "loading";
                const mL = stats[p.long.symbol]?.mark, mS = stats[p.short.symbol]?.mark;
                const qL = lotsToUnits(BigInt(p.long.lots), p.long.lotDecimals), qS = lotsToUnits(BigInt(p.short.lots), p.short.lotDecimals);
                const pnl = mL && mS ? (mL - p.long.entry) * qL + (p.short.entry - mS) * qS : null;
                const legs = phoenix ? closeLegs(p, phoenix.positions) : [];
                return (
                  <li key={p.id} className={`pair state-${state}`}>
                    <div className="pair-name"><i className="key key-buy" />{p.long.symbol} <span>over</span> <i className="key key-sell" />{p.short.symbol}</div>
                    <div className="pair-pnl">{pnl === null ? "…" : usd(pnl)}<small>Estimated, before fees and funding</small></div>
                    <p className="pair-state">{{
                      loading: "Checking positions…", paired: "Both sides open.",
                      "long-only": `Only ${p.long.symbol} is still open. ${p.short.symbol} was closed or liquidated, so this is no longer hedged.`,
                      "short-only": `Only ${p.short.symbol} is still open. ${p.long.symbol} was closed or liquidated, so this is no longer hedged.`,
                      changed: "These positions were changed outside this app. Closing only reduces them by up to what this pair opened.",
                      closed: "Both sides are closed.",
                    }[state]}</p>
                    <div className="pair-actions">
                      {state === "closed" ? <button className="quiet" onClick={() => forget(p)}>Remove from list</button> : (
                        <button className={state === "paired" ? "secondary" : "primary"} disabled={busy || !legs.length || legs.some((l) => !stats[l.symbol] || now - stats[l.symbol].at > STALE_MS)} onClick={() => close(p)}>
                          {busyPair === p.id ? label : legs.length === 2 ? "Close both" : legs.length === 1 ? `Close ${legs[0].symbol}` : "Nothing to close"}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="fine">Your pairs are saved in this browser only. On another device, manage the positions directly on Phoenix.</p>
          </section>
        )}
      </main>

      <footer>
        <p>Outpace is a hackathon prototype. It isn't audited, so keep amounts small. Phoenix isn't available in the US or sanctioned countries; check its terms before you trade. Trading with leverage can lose more than you expect, and nothing here is financial advice.</p>
      </footer>
    </div>
  );
}
