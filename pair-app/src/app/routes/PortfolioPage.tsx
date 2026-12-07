import { useEffect, useMemo } from "react";
import { Link } from "react-router";
import { canClose } from "../../config/feature-flags";
import { bpsToFraction, RISK_POLICY } from "../../config/risk-policy";
import type { OrderIntent } from "../../domain/contracts";
import { useSolBalance, useTraderState } from "../../hooks/useAccountChecks";
import { useLiveMarkets } from "../../hooks/useLiveMarkets";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { useNow } from "../../hooks/useNow";
import { useTitle } from "../../hooks/useTitle";
import { useTradeExecution } from "../../hooks/useTradeExecution";
import { useTradingAccount } from "../../hooks/useTradingAccount";
import { useWalletSession } from "../../hooks/useWalletSession";
import { PairPositionCard } from "../../components/portfolio/PairPositionCard";
import { PortfolioSummary } from "../../components/portfolio/PortfolioSummary";
import { TradeReview } from "../../components/trading/TradeReview";
import { Notice } from "../../components/ui/Notice";
import { price, shortAddress, units, usd } from "../../shared/format";
import { isActive, newlyClosed, reconcilePairs, summarize, untrackedPositions, valuePair, type ReconciledPair } from "../../systems/portfolio";
import { lotsToUnits } from "../../systems/trade-quote";
import { STEP_LABEL, useExecutionStore } from "../../stores/executionStore";
import { usePortfolioStore } from "../../stores/portfolioStore";
import { MarketLogo, MarketPair } from "../../components/ui/MarketLogo";
import { DemoPortfolio } from "../../components/portfolio/DemoPortfolio";

const explorer = (sig: string) => `https://solscan.io/tx/${sig}`;
const date = (t: number) => new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** `/portfolio` — pairs tracked in this browser, joined to verified on-chain positions (spec §5.5). */
export function PortfolioPage() {
  useTitle("Portfolio");
  const { account: walletAccount, wallets, connectTo } = useWalletSession();
  const { account, failing, refresh, refreshing } = useTradingAccount();
  const traderState = useTraderState();
  const walletLamports = useSolBalance();
  const { indexes } = useMarketRegistry();
  const { pairs, pending, setPairs } = usePortfolioStore();
  const { step, busyPairId, notice, review } = useExecutionStore();
  const now = useNow();
  const { review: startReview, confirm, cancel } = useTradeExecution();

  const positions = account ? account.positions : undefined;
  const reconciled = useMemo(() => reconcilePairs(pairs, positions, pending), [pairs, positions, pending]);
  const untracked = useMemo(() => untrackedPositions(reconciled, positions), [reconciled, positions]);
  // Once a pair is seen fully flat, record it as history so later positions in those markets are never attributed to it.
  useEffect(() => {
    const done = newlyClosed(reconciled, Date.now());
    if (!done.length) return;
    const { pairs: current, setPairs: save } = usePortfolioStore.getState();
    save(current.map((p) => { const d = done.find((x) => x.id === p.id); return d ? { ...p, closedAt: d.closedAt, closedBy: d.closedBy } : p; }));
  }, [reconciled]);
  const symbols = [...new Set([...pairs.flatMap((p) => [p.long.symbol, p.short.symbol]), ...untracked.map((u) => indexes?.byId.get(u.assetId)?.symbol ?? "")].filter(Boolean))];
  const live = useLiveMarkets([], symbols);
  const marks = Object.fromEntries(Object.entries(live.stats).map(([s, v]) => [s, v.mark]));
  const values = new Map(reconciled.map((r) => [r.pair.id, valuePair(r, marks, traderState?.positions)]));
  const summary = summarize(reconciled, values, untracked);
  const active = reconciled.filter((r) => isActive(r.status) || r.status === "unverified");
  const history = reconciled.filter((r) => r.status === "closed" || r.status === "externally_closed").sort((a, b) => b.pair.openedAt - a.pair.openedAt);

  function reviewClose(r: ReconciledPair, orders: OrderIntent[]) {
    const legs = orders.map((o) => {
      const lotDecimals = o.assetId === r.pair.long.assetId ? r.pair.long.lotDecimals : r.pair.short.lotDecimals;
      const u = lotsToUnits(o.lots, lotDecimals), mark = live.stats[o.symbol]?.mark ?? null;
      return { symbol: o.symbol, side: o.side, units: u, expectedPrice: mark, limitPrice: o.limitPrice, usd: mark ? u * mark : null };
    });
    const fee = legs.every((l) => l.usd !== null && indexes?.bySymbol.get(l.symbol))
      ? legs.reduce((s, l) => s + l.usd! * indexes!.bySymbol.get(l.symbol)!.takerFee, 0) : null;
    void startReview("close", r.pair, orders, {
      legs, grossUsd: legs.every((l) => l.usd !== null) ? legs.reduce((s, l) => s + l.usd!, 0) : null,
      feesUsd: fee, fundingPerDayUsd: null, estimatedMarginUsd: null, availableCollateralUsd: null,
    });
  }
  const refreshClose = (r: ReconciledPair) => {
    const slip = bpsToFraction(RISK_POLICY.closeSlippageBps);
    reviewClose(r, r.closable.map((l) => {
      const mark = live.stats[l.symbol]?.mark ?? 0;
      return { symbol: l.symbol, assetId: l.assetId, side: l.side, lots: l.lots, limitPrice: l.side === "buy" ? mark * (1 + slip) : mark * (1 - slip), reduceOnly: true };
    }));
  };

  if (!walletAccount) return (
    <>
    <section className="compose">
      <h1>Your pairs</h1>
      <p className="sub">Connect the wallet you trade with to see the pairs you opened with Outpace.</p>
      {wallets.length ? <div className="connect">{wallets.map((w) => <button key={w.name} className="primary" onClick={() => connectTo(w)}><img src={w.icon} alt="" width={20} height={20} />Connect {w.name}</button>)}</div>
        : <Notice>No Solana wallet found. On a computer, install Phantom or Solflare. On a phone, open this page in your wallet app's browser.</Notice>}
    </section>
    <section className="pairs pairs-demo-only"><DemoPortfolio showNotice /></section>
    </>
  );

  return (
    <section className="pairs" aria-labelledby="pairs-title">
      <h1 id="pairs-title">Your pairs</h1>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {account === null && <Notice>This wallet doesn't have a Phoenix account yet. <a href="https://phoenix.trade" target="_blank" rel="noreferrer">Set one up on Phoenix</a>.</Notice>}
      {account !== null && <PortfolioSummary s={summary} checkedAt={account?.fetchedAt ?? null} failing={failing} refreshing={refreshing} onRefresh={refresh} />}

      {pending?.kind === "open" && (
        <ul><li className="pair status-pending_open">
          <div className="pair-head"><div className="pair-name"><MarketLogo symbol={pending.pair.long.symbol} tone="long" size={24} />{pending.pair.long.symbol} <span>over</span> <MarketLogo symbol={pending.pair.short.symbol} tone="short" size={24} />{pending.pair.short.symbol}</div><span className="badge">Opening</span></div>
          <p className="pair-state">Sent to Solana. Waiting for confirmation, then Outpace checks both positions. <a href={explorer(pending.signature)} target="_blank" rel="noreferrer">View transaction</a></p>
        </li></ul>
      )}

      <h2>Open pairs</h2>
      {!active.length ? (
        <div className="empty"><p>No open pairs from this browser.</p><p><Link to="/matchups">Explore matchups</Link> to open one.</p></div>
      ) : (
        <ul>
          {active.map((r) => {
            const mine = busyPairId === r.pair.id;
            return (
              <PairPositionCard key={r.pair.id} r={r} value={values.get(r.pair.id)!} stats={live.stats} now={now}
                busy={(step !== "idle" && !mine) || !!pending} busyLabel={mine ? STEP_LABEL[step] : null}
                traderState={traderState} walletLamports={walletLamports} onReviewClose={reviewClose}
                review={mine && review?.kind === "close" ? (
                  <TradeReview review={review} live={canClose()} busy={step !== "reviewing"} onConfirm={() => void confirm()} onCancel={cancel} onRefresh={() => refreshClose(r)} />
                ) : undefined} />
            );
          })}
        </ul>
      )}

      <DemoPortfolio showNotice={false} />

      {untracked.length > 0 && <OtherPositions untracked={untracked} indexes={indexes} stats={live.stats} />}

      {history.length > 0 && (
        <section aria-labelledby="history-title">
          <h2 id="history-title">History</h2>
          <ul className="history-list">
            {history.map((r) => (
              <li key={r.pair.id}>
                <div><MarketPair long={r.pair.long.symbol} short={r.pair.short.symbol} size={22} /> <b>{r.pair.long.symbol} over {r.pair.short.symbol}</b><span className="muted"> opened {date(r.pair.openedAt)}, {r.status === "closed" ? "closed in Outpace" : "closed outside Outpace"}</span></div>
                <div className="history-links">
                  {r.pair.openingSignature && <a href={explorer(r.pair.openingSignature)} target="_blank" rel="noreferrer">Opening transaction</a>}
                  {r.pair.closingSignatures.map((s, i) => <a key={s} href={explorer(s)} target="_blank" rel="noreferrer">Closing transaction{r.pair.closingSignatures.length > 1 ? ` ${i + 1}` : ""}</a>)}
                  <button className="quiet small" onClick={() => setPairs(pairs.filter((x) => x.id !== r.pair.id))}>Remove from list</button>
                </div>
                <p className="fine">Entry: {r.pair.long.symbol} {price(r.pair.long.entry)}, {r.pair.short.symbol} {price(r.pair.short.entry)}. Final P&amp;L and funding are on Phoenix.</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="fine">Pairs are saved in this browser only{account ? `, for account ${shortAddress(account.tradingAccountAddress)}` : ""}. Positions themselves are always read from the chain.</p>
    </section>
  );
}

const SHOWN = 8;

/** Positions Outpace didn't open (PORT-09), largest first. Long lists are collapsed so they don't bury your pairs. */
function OtherPositions({ untracked, indexes, stats }: {
  untracked: ReturnType<typeof untrackedPositions>; indexes: ReturnType<typeof useMarketRegistry>["indexes"]; stats: Record<string, { mark: number }>;
}) {
  const rows = untracked.map((u) => {
    const m = indexes?.byId.get(u.assetId), mark = m ? stats[m.symbol]?.mark : undefined;
    const size = m ? Math.abs(lotsToUnits(u.lots, m.lotDecimals)) : null;
    return { ...u, symbol: m?.symbol ?? `Market ${u.assetId}`, size, value: size !== null && mark ? size * mark : null };
  }).sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const table = (list: typeof rows) => (
    <table className="legs untracked">
      <thead><tr><th scope="col">Market</th><th scope="col">Side</th><th scope="col">Size</th><th scope="col">Value</th></tr></thead>
      <tbody>{list.map((r) => (
        <tr key={r.assetId}><th scope="row"><MarketLogo symbol={r.symbol} />{r.symbol}</th><td>{r.lots > 0n ? "Long" : "Short"}</td><td>{r.size === null ? "…" : units(r.size)}</td><td>{r.value === null ? "…" : usd(r.value)}</td></tr>
      ))}</tbody>
    </table>
  );
  return (
    <section aria-labelledby="untracked-title">
      <h2 id="untracked-title">Other Phoenix positions</h2>
      <p className="fine">{untracked.length} {untracked.length === 1 ? "position" : "positions"} opened outside Outpace, or from another browser. Outpace doesn't manage these; use Phoenix to change them.</p>
      {table(rows.slice(0, SHOWN))}
      {rows.length > SHOWN && (
        <details className="more">
          <summary>Show all {rows.length} positions</summary>
          {table(rows.slice(SHOWN))}
        </details>
      )}
    </section>
  );
}
