import type { OrderIntent } from "../../domain/contracts";
import { useDemoExecution } from "../../hooks/useDemoExecution";
import { useLiveMarkets } from "../../hooks/useLiveMarkets";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { useNow } from "../../hooks/useNow";
import { DEMO_LAMPORTS, DEMO_SYMBOLS, PAPER_STEP_LABEL, demoFeed, demoTraderState } from "../../systems/demo";
import { isActive, reconcilePairs, valuePair, type ReconciledPair } from "../../systems/portfolio";
import { lotsToUnits } from "../../systems/trade-quote";
import { price } from "../../shared/format";
import { demoPositions, useDemoStore } from "../../stores/demoStore";
import { useExecutionStore } from "../../stores/executionStore";
import { TradeReview } from "../trading/TradeReview";
import { Notice } from "../ui/Notice";
import { PairPositionCard } from "./PairPositionCard";
import { MarketPair } from "../ui/MarketLogo";

const date = (t: number) => new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Paper trades against the practice balance. Shown with or without a wallet; kept apart from real pairs. */
export function DemoPortfolio({ showNotice }: { showNotice: boolean }) {
  const { pairs, save } = useDemoStore();
  const { indexes } = useMarketRegistry();
  const now = useNow();
  const live = demoFeed(useLiveMarkets([], DEMO_SYMBOLS), now);
  const { step, busyPairId, notice, review } = useExecutionStore();
  const { review: startReview, confirm, cancel } = useDemoExecution();
  if (!pairs.length) return null;

  const reconciled = reconcilePairs(pairs, demoPositions(pairs), null);
  const marks = Object.fromEntries(Object.entries(live.stats).map(([s, v]) => [s, v.mark]));
  const open = reconciled.filter((r) => isActive(r.status));
  const closed = reconciled.filter((r) => !isActive(r.status)).sort((a, b) => b.pair.openedAt - a.pair.openedAt);

  function reviewClose(r: ReconciledPair, orders: OrderIntent[]) {
    const legs = orders.map((o) => {
      const lotDecimals = o.assetId === r.pair.long.assetId ? r.pair.long.lotDecimals : r.pair.short.lotDecimals;
      const u = lotsToUnits(o.lots, lotDecimals), mark = live.stats[o.symbol]?.mark ?? null;
      return { symbol: o.symbol, side: o.side, units: u, expectedPrice: mark, limitPrice: o.limitPrice, usd: mark ? u * mark : null };
    });
    const fee = legs.reduce((s, l) => s + (l.usd ?? 0) * (indexes?.bySymbol.get(l.symbol)?.takerFee ?? 0), 0);
    void startReview("close", r.pair, orders, {
      legs, grossUsd: legs.reduce((s, l) => s + (l.usd ?? 0), 0), feesUsd: fee, fundingPerDayUsd: null, estimatedMarginUsd: null, availableCollateralUsd: null,
    });
  }

  return (
    <section className="demo-portfolio" aria-labelledby="demo-title">
      <div className="paper-head">
        <h2 id="demo-title">Paper trades</h2>
        <button className="quiet small" disabled={step !== "idle"} onClick={() => save([])}>Reset paper trades</button>
      </div>
      {showNotice && notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {open.length > 0 && (
        <ul>
          {open.map((r) => {
            const mine = busyPairId === r.pair.id;
            return (
              <PairPositionCard key={r.pair.id} demo r={r} value={valuePair(r, marks)} stats={live.stats} now={now}
                busy={step !== "idle" && !mine} busyLabel={mine ? PAPER_STEP_LABEL[step] : null}
                traderState={demoTraderState(0)} walletLamports={DEMO_LAMPORTS} onReviewClose={reviewClose}
                review={mine && review?.kind === "close" ? (
                  <TradeReview demo review={review} live busy={step !== "reviewing"} onConfirm={() => void confirm()} onCancel={cancel}
                    onRefresh={() => reviewClose(r, review.orders)} />
                ) : undefined} />
            );
          })}
        </ul>
      )}
      {closed.length > 0 && (
        <ul className="history-list">
          {closed.map((r) => (
            <li key={r.pair.id}>
              <div><MarketPair long={r.pair.long.symbol} short={r.pair.short.symbol} size={22} /> <b>{r.pair.long.symbol} over {r.pair.short.symbol}</b>
                <span className="muted"> opened {date(r.pair.openedAt)}{r.pair.closedAt ? `, closed ${date(r.pair.closedAt)}` : ""} (paper)</span></div>
              <p className="fine">Entry: {r.pair.long.symbol} {price(r.pair.long.entry)}, {r.pair.short.symbol} {price(r.pair.short.entry)}.{" "}
                <button className="quiet small" onClick={() => save(pairs.filter((x) => x.id !== r.pair.id))}>Remove from list</button></p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
