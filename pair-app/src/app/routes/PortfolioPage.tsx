import { canClose } from "../../config/feature-flags";
import { bpsToFraction, RISK_POLICY } from "../../config/risk-policy";
import type { OrderIntent, PairRecord } from "../../domain/contracts";
import { useSolBalance, useTraderState } from "../../hooks/useAccountChecks";
import { useLiveMarkets } from "../../hooks/useLiveMarkets";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { useNow } from "../../hooks/useNow";
import { useTitle } from "../../hooks/useTitle";
import { useTradeExecution } from "../../hooks/useTradeExecution";
import { useTradingAccount } from "../../hooks/useTradingAccount";
import { useWalletSession } from "../../hooks/useWalletSession";
import { PairPositionCard } from "../../components/portfolio/PairPositionCard";
import { TradeReview } from "../../components/trading/TradeReview";
import { Notice } from "../../components/ui/Notice";
import { lotsToUnits } from "../../systems/trade-quote";
import { STEP_LABEL, useExecutionStore } from "../../stores/executionStore";
import { usePortfolioStore } from "../../stores/portfolioStore";

/** `/portfolio` — pairs tracked in this browser, checked against the chain (spec §5.5). */
export function PortfolioPage() {
  useTitle("Portfolio");
  const { account: walletAccount, wallets, connectTo } = useWalletSession();
  const { account } = useTradingAccount();
  const traderState = useTraderState();
  const walletLamports = useSolBalance();
  const { indexes } = useMarketRegistry();
  const { pairs, pending, setPairs } = usePortfolioStore();
  const { step, busyPairId, notice, review } = useExecutionStore();
  const live = useLiveMarkets([], pairs.flatMap((p) => [p.long.symbol, p.short.symbol]));
  const now = useNow();
  const { review: startReview, confirm, cancel } = useTradeExecution();

  function reviewClose(pair: PairRecord, orders: OrderIntent[]) {
    const legs = orders.map((o) => {
      const lotDecimals = o.assetId === pair.long.assetId ? pair.long.lotDecimals : pair.short.lotDecimals;
      const u = lotsToUnits(o.lots, lotDecimals), mark = live.stats[o.symbol]?.mark ?? null;
      return { symbol: o.symbol, side: o.side, units: u, expectedPrice: mark, limitPrice: o.limitPrice, usd: mark ? u * mark : null };
    });
    const fee = legs.every((l) => l.usd !== null && indexes?.bySymbol.get(l.symbol))
      ? legs.reduce((s, l) => s + l.usd! * indexes!.bySymbol.get(l.symbol)!.takerFee, 0) : null;
    void startReview("close", pair, orders, {
      legs, grossUsd: legs.every((l) => l.usd !== null) ? legs.reduce((s, l) => s + l.usd!, 0) : null,
      feesUsd: fee, fundingPerDayUsd: null, estimatedMarginUsd: null, availableCollateralUsd: null,
    });
  }

  if (!walletAccount) return (
    <section className="compose">
      <h1>Your pairs</h1>
      <p className="sub">Connect the wallet you trade with to see the pairs you opened with Outpace.</p>
      {wallets.length ? <div className="connect">{wallets.map((w) => <button key={w.name} className="primary" onClick={() => connectTo(w)}><img src={w.icon} alt="" width={20} height={20} />Connect {w.name}</button>)}</div>
        : <Notice>No Solana wallet found. On a computer, install Phantom or Solflare. On a phone, open this page in your wallet app's browser.</Notice>}
    </section>
  );

  return (
    <section className="pairs" aria-labelledby="pairs-title">
      <h1 id="pairs-title">Your pairs</h1>
      {pending && <Notice>{pending.kind === "open" ? "Opening" : "Closing"} {pending.pair.long.symbol} / {pending.pair.short.symbol}. Waiting for Solana to confirm…</Notice>}
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {account === null && <Notice>This wallet doesn't have a Phoenix account yet.</Notice>}
      {!pairs.length ? <p className="sub">You haven't opened any pairs from this browser yet.</p> : (
        <ul>
          {pairs.map((p) => {
            const mine = busyPairId === p.id;
            return (
              <PairPositionCard key={p.id} pair={p} positions={account ? account.positions : null} stats={live.stats} now={now}
                busy={(step !== "idle" && !mine) || !!pending} busyLabel={mine ? STEP_LABEL[step] : null}
                traderState={traderState} walletLamports={walletLamports}
                onReviewClose={reviewClose} onForget={(pair) => setPairs(pairs.filter((x) => x.id !== pair.id))}
                review={mine && review?.kind === "close" ? (
                  <TradeReview review={review} live={canClose()} busy={step !== "reviewing"} onConfirm={() => void confirm()} onCancel={cancel}
                    onRefresh={() => reviewClose(review.pair, review.orders.map((o) => {
                      const mark = live.stats[o.symbol]?.mark ?? o.limitPrice, slip = bpsToFraction(RISK_POLICY.closeSlippageBps);
                      return { ...o, limitPrice: o.side === "buy" ? mark * (1 + slip) : mark * (1 - slip) };
                    }))} />
                ) : undefined} />
            );
          })}
        </ul>
      )}
      <p className="fine">Your pairs are saved in this browser only. On another device, manage the positions directly on Phoenix.</p>
    </section>
  );
}
