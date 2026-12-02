import { bpsToFraction, RISK_POLICY } from "../../config/risk-policy";
import type { OrderIntent, PairRecord, Positions } from "../../domain/contracts";
import { price, usd } from "../../shared/format";
import type { TraderState } from "../../infrastructure/phoenix/trader-state-adapter";
import type { LiveStats } from "../../systems/market-data";
import { pairPnlUsd } from "../../systems/pair-analytics";
import { closeLegs, pairState, type PairState } from "../../systems/portfolio";
import { evaluateClosing, isBlocked } from "../../systems/risk-management";
import { canClose } from "../../config/feature-flags";
import type { ReactNode } from "react";

const STATE_TEXT = (p: PairRecord): Record<PairState | "loading", string> => ({
  loading: "Checking positions…",
  paired: "Both sides open.",
  "long-only": `Only ${p.long.symbol} is still open. ${p.short.symbol} was closed or liquidated, so this is no longer hedged.`,
  "short-only": `Only ${p.short.symbol} is still open. ${p.long.symbol} was closed or liquidated, so this is no longer hedged.`,
  changed: "These positions were changed outside this app. Closing only reduces them by up to what this pair opened.",
  closed: "Both sides are closed.",
});

/** One tracked pair, reconciled against the chain (PORT-02, PORT-05, PORT-06). Closing goes through a review first. */
export function PairPositionCard({ pair, positions, stats, now, busy, busyLabel, traderState, walletLamports, onReviewClose, onForget, review }: {
  pair: PairRecord; positions: Positions | null; stats: Record<string, LiveStats>; now: number;
  busy: boolean; busyLabel: string | null; traderState: TraderState | null | undefined; walletLamports: number | undefined;
  onReviewClose: (pair: PairRecord, orders: OrderIntent[]) => void; onForget: (pair: PairRecord) => void; review?: ReactNode;
}) {
  const state: PairState | "loading" = positions ? pairState(pair, positions) : "loading";
  const pnl = pairPnlUsd(pair, stats[pair.long.symbol]?.mark, stats[pair.short.symbol]?.mark);
  const legs = positions ? closeLegs(pair, positions) : [];
  const pricesFresh = legs.every((l) => stats[l.symbol] && now - stats[l.symbol].at <= RISK_POLICY.quoteLifetimeMs);
  const findings = evaluateClosing({ hasPendingExecution: busy, pricesFresh, traderState, walletLamports });
  const blocked = isBlocked(findings);
  const slip = bpsToFraction(RISK_POLICY.closeSlippageBps);
  const liq = legs.map((l) => ({ symbol: l.symbol, price: traderState?.markets.get(l.symbol)?.liquidationPrice ?? null })).filter((l) => l.price);

  function close() {
    onReviewClose(pair, legs.map((l) => {
      const mark = stats[l.symbol]!.mark;
      return { symbol: l.symbol, assetId: l.assetId, side: l.side, lots: l.lots, limitPrice: l.side === "buy" ? mark * (1 + slip) : mark * (1 - slip), reduceOnly: true };
    }));
  }
  const action = legs.length === 2 ? "Close both" : legs.length === 1 ? `Close ${legs[0].symbol}` : "Nothing to close";
  const notes = findings.filter((f) => f.severity === "blocking" && f.code !== "STALE_QUOTE" && f.code !== "TRANSACTION_UNKNOWN");

  return (
    <li className={`pair state-${state}`}>
      <div className="pair-name"><i className="key key-long" />{pair.long.symbol} <span>over</span> <i className="key key-short" />{pair.short.symbol}</div>
      <div className="pair-pnl">{pnl === null ? "…" : usd(pnl)}<small>Estimated, before fees and funding</small></div>
      <p className="pair-state">{STATE_TEXT(pair)[state]}</p>
      {liq.length > 0 && <p className="pair-liq">Phoenix liquidation price: {liq.map((l) => `${l.symbol} ${price(l.price!)}`).join(", ")}</p>}
      {notes.map((f, i) => <p key={i} className="pair-liq">{f.message}</p>)}
      <div className="pair-actions">
        {state === "closed" ? <button className="quiet" onClick={() => onForget(pair)}>Remove from list</button> : !review && (
          <button className={state === "paired" ? "secondary" : "primary"} disabled={blocked || !legs.length} onClick={close}>
            {busyLabel ?? (canClose() ? `Review: ${action.toLowerCase()}` : `Review (simulation): ${action.toLowerCase()}`)}
          </button>
        )}
      </div>
      {review && <div className="pair-review">{review}</div>}
    </li>
  );
}
