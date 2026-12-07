import type { ReactNode } from "react";
import { canClose } from "../../config/feature-flags";
import { bpsToFraction, RISK_POLICY } from "../../config/risk-policy";
import type { OrderIntent } from "../../domain/contracts";
import type { TraderState } from "../../infrastructure/phoenix/trader-state-adapter";
import { gapPoints, price, units, usd } from "../../shared/format";
import type { LiveStats } from "../../systems/market-data";
import { summarizeGap } from "../../systems/pair-analytics";
import type { PairValue, ReconciledPair } from "../../systems/portfolio";
import { evaluateClosing, isBlocked } from "../../systems/risk-management";
import { usePairSinceOpen } from "../../hooks/usePairSinceOpen";
import { GapSparkline } from "../charts/GapSparkline";
import { MarketLogo } from "../ui/MarketLogo";

const STATUS_LABEL: Record<ReconciledPair["status"], string> = {
  pending_open: "Opening", open: "Open", imbalanced: "Changed outside Outpace", unhedged: "One side only",
  pending_close: "Closing", closed: "Closed", externally_closed: "Closed outside Outpace", unverified: "Not checked", failed: "Failed",
};

/** One tracked pair, reconciled against the chain (PORT-02, PORT-04–07). Closing always goes through a review. */
export function PairPositionCard({ r, value, stats, now, busy, busyLabel, traderState, walletLamports, onReviewClose, review, demo = false }: {
  r: ReconciledPair; value: PairValue; stats: Record<string, LiveStats>; now: number; demo?: boolean;
  busy: boolean; busyLabel: string | null; traderState: TraderState | null | undefined; walletLamports: number | undefined;
  onReviewClose: (r: ReconciledPair, orders: OrderIntent[]) => void; review?: ReactNode;
}) {
  const { pair, status, closable } = r;
  const pricesFresh = closable.every((l) => stats[l.symbol] && now - stats[l.symbol].at <= RISK_POLICY.quoteLifetimeMs);
  const findings = evaluateClosing({ hasPendingExecution: busy, pricesFresh, traderState, walletLamports });
  const slip = bpsToFraction(RISK_POLICY.closeSlippageBps);
  const liq = closable.map((l) => ({ symbol: l.symbol, price: traderState?.markets.get(l.symbol)?.liquidationPrice ?? null })).filter((l) => l.price);
  const action = closable.length === 2 ? "close both" : closable.length === 1 ? `close ${closable[0].symbol}` : null;
  const notes = findings.filter((f) => f.severity === "blocking" && f.code !== "STALE_QUOTE" && f.code !== "TRANSACTION_UNKNOWN");

  function close() {
    onReviewClose(r, closable.map((l) => {
      const mark = stats[l.symbol]!.mark;
      return { symbol: l.symbol, assetId: l.assetId, side: l.side, lots: l.lots, limitPrice: l.side === "buy" ? mark * (1 + slip) : mark * (1 - slip), reduceOnly: true };
    }));
  }

  return (
    <li className={`pair status-${status}`}>
      <div className="pair-head">
        <div className="pair-name"><MarketLogo symbol={pair.long.symbol} tone="long" size={24} />{pair.long.symbol} <span>over</span> <MarketLogo symbol={pair.short.symbol} tone="short" size={24} />{pair.short.symbol}</div>
        <span className="badge">{STATUS_LABEL[status]}</span>
      </div>
      <div className="pair-pnl">{value.pnlUsd === null ? "…" : usd(value.pnlUsd)}<small>Estimated P&amp;L, before fees and funding</small></div>
      {r.reason && <p className="pair-state">{r.reason}</p>}
      {value.legs.length > 0 && (
        <table className="legs">
          <caption className="visually-hidden">Positions in this pair</caption>
          <thead><tr><th scope="col">Side</th><th scope="col">Size</th><th scope="col">Entry</th><th scope="col">Now</th><th scope="col">P&amp;L</th></tr></thead>
          <tbody>
            {value.legs.map((l) => (
              <tr key={l.symbol}>
                <th scope="row"><MarketLogo symbol={l.symbol} tone={l.side} />{l.side === "long" ? "Long" : "Short"} {l.symbol}</th>
                <td>{units(l.units)}</td><td>{price(l.entry)}</td><td>{l.mark === null ? "…" : price(l.mark)}</td><td>{l.pnlUsd === null ? "…" : usd(l.pnlUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {status === "open" && <SinceOpen r={r} />}
      {liq.length > 0 && <p className="pair-liq">Phoenix liquidation price: {liq.map((l) => `${l.symbol} ${price(l.price!)}`).join(", ")}</p>}
      {notes.map((f, i) => <p key={i} className="pair-liq">{f.message}</p>)}
      {action && !review && (
        <div className="pair-actions">
          <button className={status === "open" ? "secondary" : "primary"} disabled={isBlocked(findings)} onClick={close}>
            {busyLabel ?? (demo || canClose() ? `Review: ${action}` : `Review (simulation): ${action}`)}
          </button>
        </div>
      )}
      {review && <div className="pair-review">{review}</div>}
    </li>
  );
}

function SinceOpen({ r }: { r: ReconciledPair }) {
  const h = usePairSinceOpen(r.pair);
  const s = h.status === "ready" ? summarizeGap(h.points) : null;
  if (h.status !== "ready" || !h.points || !s) return <p className="pair-liq">The gap chart appears once this pair has some price history.</p>;
  const lead = s.leader === "level" ? "Level since you opened" : `${s.leader === "long" ? r.pair.long.symbol : r.pair.short.symbol} ahead by ${gapPoints(s.gapPercentagePoints)} since you opened`;
  return (
    <div className="pair-since">
      <GapSparkline points={h.points} height={44} />
      <p className="pair-liq">{lead}. Uses Phoenix mark prices, so it can differ slightly from your fills.</p>
    </div>
  );
}
