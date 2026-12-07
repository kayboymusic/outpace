import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { canOpen } from "../../config/feature-flags";
import { maxNotionalPerLegUsd, RISK_POLICY } from "../../config/risk-policy";
import type { MarketDefinition, PairRecord } from "../../domain/contracts";
import { NETWORK } from "../../config/environment";
import { useLiveMarkets } from "../../hooks/useLiveMarkets";
import { useNow } from "../../hooks/useNow";
import { useTradeExecution } from "../../hooks/useTradeExecution";
import { useSolBalance, useTraderState } from "../../hooks/useAccountChecks";
import { estimateInitialMarginUsd } from "../../systems/trade-execution";
import { STEP_LABEL } from "../../stores/executionStore";
import { TradeReview } from "./TradeReview";
import { useTradingAccount } from "../../hooks/useTradingAccount";
import { useWalletSession } from "../../hooks/useWalletSession";
import { price, units, usd } from "../../shared/format";
import { evaluateOpening, isBlocked } from "../../systems/risk-management";
import { lotsToUnits, quoteOpen } from "../../systems/trade-quote";
import { useExecutionStore } from "../../stores/executionStore";
import { usePortfolioStore } from "../../stores/portfolioStore";
import { Notice } from "../ui/Notice";
import { MarketLogo } from "../ui/MarketLogo";
import { DEMO, DEMO_LAMPORTS, PAPER_STEP_LABEL, demoAccount, demoFeed, demoTraderState, isDemoPair } from "../../systems/demo";
import { useDemoExecution } from "../../hooks/useDemoExecution";
import { demoPositions, useDemoStore } from "../../stores/demoStore";

/** Size, price limit, live quote and the one button that opens the pair (spec §5.3–5.4). */
export function TradePanel({ long, short }: { long: MarketDefinition; short: MarketDefinition }) {
  const [amount, setAmount] = useState("100");
  const [slippageBps, setSlippageBps] = useState<number>(RISK_POLICY.defaultSlippageBps);
  // NVDA vs AMD runs as a labelled demo against a sample account (systems/demo). Everything else is real.
  const demo = isDemoPair(long.symbol, short.symbol);
  const liveFeed = useLiveMarkets([long.symbol, short.symbol], [long.symbol, short.symbol]);
  const now = useNow();
  const live = demo ? demoFeed(liveFeed, now, [long.symbol, short.symbol]) : liveFeed;
  const { wallets, account: walletAccount, connectTo } = useWalletSession();
  const { account: realAccount } = useTradingAccount();
  const realPending = usePortfolioStore((s) => s.pending);
  const realPairCount = usePortfolioStore((s) => s.pairs.length);
  const demoPairs = useDemoStore((s) => s.pairs);
  const { step, notice, review: pendingReview } = useExecutionStore();
  const realExec = useTradeExecution(), demoExec = useDemoExecution();
  const { review, confirm, cancel } = demo ? demoExec : realExec;
  const realTraderState = useTraderState();
  const realLamports = useSolBalance();
  const openDemo = demoPairs.filter((x) => !x.closedAt);
  const account = demo ? demoAccount(demoPositions(demoPairs)) : realAccount;
  const traderState = demo ? demoTraderState(openDemo.reduce((m, x) => m + (estimateInitialMarginUsd([
    { usd: Number(x.long.lots) / 10 ** x.long.lotDecimals * x.long.entry, maxLeverage: long.maxLeverage },
    { usd: Number(x.short.lots) / 10 ** x.short.lotDecimals * x.short.entry, maxLeverage: short.maxLeverage }]) ?? 0), 0)) : realTraderState;
  const walletLamports = demo ? DEMO_LAMPORTS : realLamports;
  const pending = demo ? null : realPending;
  const pairCount = demo ? openDemo.length : realPairCount;
  const openReview = pendingReview?.kind === "open" ? pendingReview : null;
  // A changed amount or limit is a different trade: drop any review of the old one (spec §5.3).
  useEffect(() => { if (useExecutionStore.getState().review?.kind === "open") cancel(); }, [amount, slippageBps, cancel]);

  const quote = useMemo(() => quoteOpen({
    long, short, longBook: live.books[long.symbol], shortBook: live.books[short.symbol],
    longFundingYear: live.stats[long.symbol]?.fundingYear, shortFundingYear: live.stats[short.symbol]?.fundingYear,
    notionalPerLegUsd: Number(amount), slippageBps, feed: live, now,
  }), [long, short, live, amount, slippageBps, now]);
  const ready = quote.ok ? quote : null;
  const findings = (walletAccount || demo ? evaluateOpening({
    account, long, short, hasPendingExecution: !!pending, traderState, walletLamports, quote: ready ?? undefined, slippageBps, now,
  }) : []).filter((f) => !(demo && f.code === "TRADING_PAUSED"));
  const blocked = isBlocked(findings);
  const busy = step !== "idle" || !!pending;
  const live_ = demo || canOpen();
  const label = (demo ? PAPER_STEP_LABEL[step] : STEP_LABEL[step]) ?? (pending ? "Waiting for the last trade" : live_ ? "Review trade" : "Review trade (simulation)");

  function open() {
    if (!ready || !account || (!demo && !walletAccount)) return;
    const pair: PairRecord = {
      schemaVersion: 1, id: crypto.randomUUID(), network: NETWORK, walletAddress: demo ? DEMO.address : walletAccount!.address, accountAddress: account.tradingAccountAddress,
      long: { symbol: long.symbol, assetId: long.id, lots: String(ready.longLots), entry: ready.longFill.avg, lotDecimals: long.lotDecimals },
      short: { symbol: short.symbol, assetId: short.id, lots: String(ready.shortLots), entry: ready.shortFill.avg, lotDecimals: short.lotDecimals },
      openingSignature: "", closingSignatures: [], openedAt: Date.now(),
    };
    void review("open", pair, [
      { symbol: long.symbol, assetId: long.id, side: "buy", lots: ready.longLots, limitPrice: ready.longFill.limit, reduceOnly: false },
      { symbol: short.symbol, assetId: short.id, side: "sell", lots: ready.shortLots, limitPrice: ready.shortFill.limit, reduceOnly: false },
    ], {
      legs: [
        { symbol: long.symbol, side: "buy", units: lotsToUnits(ready.longLots, long.lotDecimals), expectedPrice: ready.longFill.avg, limitPrice: ready.longFill.limit, usd: ready.longUsd },
        { symbol: short.symbol, side: "sell", units: lotsToUnits(ready.shortLots, short.lotDecimals), expectedPrice: ready.shortFill.avg, limitPrice: ready.shortFill.limit, usd: ready.shortUsd },
      ],
      grossUsd: ready.grossUsd, feesUsd: ready.feesUsd, fundingPerDayUsd: ready.fundingPerDayUsd,
      estimatedMarginUsd: estimateInitialMarginUsd([{ usd: ready.longUsd, maxLeverage: long.maxLeverage }, { usd: ready.shortUsd, maxLeverage: short.maxLeverage }]),
      availableCollateralUsd: traderState?.availableCollateralUsd ?? null,
    });
  }

  return (
    <section className="ticket" aria-labelledby="ticket-title">
      <div className="ticket-head"><h2 id="ticket-title">Your trade</h2>{demo && <span className="paper-chip">Paper trading</span>}</div>
      <div className="ticket-grid">
        <div className="inputs">
          <label className="field">
            <span>Amount on each side</span>
            <span className="money"><span aria-hidden="true">$</span>
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-describedby="amount-help" />
            </span>
            <small id="amount-help">From {usd(RISK_POLICY.minNotionalPerLegUsd, 0)} to {usd(maxNotionalPerLegUsd(), 0)} while this app is in beta. Your total exposure is twice this.</small>
          </label>
          <fieldset className="field">
            <legend>Price limit</legend>
            <div className="segmented">
              {RISK_POLICY.slippageChoicesBps.map((b) => <button key={b} type="button" aria-pressed={slippageBps === b} onClick={() => setSlippageBps(b)}>{(b / 100).toFixed(b < 50 ? 2 : 1)}%</button>)}
            </div>
            <small>If either side would fill at a worse price than this, nothing is traded.</small>
          </fieldset>
        </div>

        <div className="summary">
          {openReview ? null : !quote.ok ? <Notice>{quote.message}</Notice> : (
            <dl>
              <div><dt><MarketLogo symbol={long.symbol} tone="long" />Buy {long.symbol}</dt><dd>{units(lotsToUnits(quote.longLots, long.lotDecimals))} {long.symbol} at about {price(quote.longFill.avg)}<small>{usd(quote.longUsd)}, no higher than {price(quote.longFill.limit)}</small></dd></div>
              <div><dt><MarketLogo symbol={short.symbol} tone="short" />Sell {short.symbol}</dt><dd>{units(lotsToUnits(quote.shortLots, short.lotDecimals))} {short.symbol} at about {price(quote.shortFill.avg)}<small>{usd(quote.shortUsd)}, no lower than {price(quote.shortFill.limit)}</small></dd></div>
              <div><dt>Trading fees to open</dt><dd>{usd(quote.feesUsd)}<small>About the same again to close</small></dd></div>
              <div><dt>Funding</dt><dd>{quote.fundingPerDayUsd === null ? (live.stats[long.symbol] && live.stats[short.symbol] ? "Unavailable" : "Loading…") : Math.abs(quote.fundingPerDayUsd) < 0.005 ? "Less than $0.01 a day" : quote.fundingPerDayUsd > 0 ? `You pay about ${usd(quote.fundingPerDayUsd)} a day` : `You receive about ${usd(-quote.fundingPerDayUsd)} a day`}<small>Estimate at today's rates, which change every hour</small></dd></div>
            </dl>
          )}

          {findings.filter((f) => f.code !== "TRADING_PAUSED").map((f, i) => (
            f.code === "ACCOUNT_NOT_FOUND"
              ? <Notice key={i}>{f.message} Set one up and add collateral at <a href="https://phoenix.trade" target="_blank" rel="noreferrer">phoenix.trade</a>, then come back.</Notice>
              : f.code === "INSUFFICIENT_COLLATERAL"
                ? <Notice key={i} tone="warning">{f.message} Add some at <a href="https://phoenix.trade" target="_blank" rel="noreferrer">phoenix.trade</a> before trading.</Notice>
                : <Notice key={i} tone={f.severity === "warning" ? "warning" : "info"}>{f.message}</Notice>
          ))}
          {account && account.collateralUsd > 0 && <p className="collateral">{demo ? "Practice balance" : "USDC collateral in Phoenix"}: {usd(account.collateralUsd)}</p>}

          {!walletAccount && !demo ? (
            <div className="connect">
              {wallets.length ? wallets.map((w) => (
                <button key={w.name} className="primary" onClick={() => connectTo(w)}><img src={w.icon} alt="" width={20} height={20} />Connect {w.name}</button>
              )) : <Notice>No Solana wallet found. On a computer, install Phantom or Solflare. On a phone, open this page in your wallet app's browser.</Notice>}
            </div>
          ) : openReview ? (
            <TradeReview review={openReview} demo={demo} live={live_} busy={step !== "reviewing"} onConfirm={() => void confirm()} onCancel={cancel} onRefresh={open} />
          ) : (
            <button className="primary go" disabled={!ready || blocked || busy} onClick={open} aria-busy={step !== "idle"}>{label}</button>
          )}
          {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
          {pairCount > 0 && <p className="fine"><Link to="/portfolio">View your {pairCount === 1 ? "pair" : `${pairCount} pairs`} in Portfolio</Link></p>}
          {!openReview && !demo && <p className="fine">Reviewing simulates the exact trade first; your wallet opens only after you confirm. Phoenix fills both sides together or neither. Each side can still be liquidated on its own later.</p>}
        </div>
      </div>
    </section>
  );
}
