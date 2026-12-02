import { bpsToFraction, RISK_POLICY } from "../../config/risk-policy";
import type { OrderIntent, PairRecord, Positions } from "../../domain/contracts";
import { usd } from "../../shared/format";
import type { LiveStats } from "../../systems/market-data";
import { pairPnlUsd } from "../../systems/pair-analytics";
import { closeLegs, pairState, type PairState } from "../../systems/portfolio";
import { evaluateClosing, isBlocked } from "../../systems/risk-management";
import { canClose } from "../../config/feature-flags";

const STATE_TEXT = (p: PairRecord): Record<PairState | "loading", string> => ({
  loading: "Checking positions…",
  paired: "Both sides open.",
  "long-only": `Only ${p.long.symbol} is still open. ${p.short.symbol} was closed or liquidated, so this is no longer hedged.`,
  "short-only": `Only ${p.short.symbol} is still open. ${p.long.symbol} was closed or liquidated, so this is no longer hedged.`,
  changed: "These positions were changed outside this app. Closing only reduces them by up to what this pair opened.",
  closed: "Both sides are closed.",
});

/** One tracked pair, reconciled against the chain (PORT-02, PORT-05, PORT-06). */
export function PairPositionCard({ pair, positions, stats, now, busy, busyLabel, onClose, onForget }: {
  pair: PairRecord; positions: Positions | null; stats: Record<string, LiveStats>; now: number;
  busy: boolean; busyLabel: string | null; onClose: (pair: PairRecord, orders: OrderIntent[]) => void; onForget: (pair: PairRecord) => void;
}) {
  const state: PairState | "loading" = positions ? pairState(pair, positions) : "loading";
  const pnl = pairPnlUsd(pair, stats[pair.long.symbol]?.mark, stats[pair.short.symbol]?.mark);
  const legs = positions ? closeLegs(pair, positions) : [];
  const pricesFresh = legs.every((l) => stats[l.symbol] && now - stats[l.symbol].at <= RISK_POLICY.quoteLifetimeMs);
  const blocked = isBlocked(evaluateClosing({ hasPendingExecution: busy, pricesFresh }));
  const slip = bpsToFraction(RISK_POLICY.closeSlippageBps);

  function close() {
    onClose(pair, legs.map((l) => {
      const mark = stats[l.symbol]!.mark;
      return { symbol: l.symbol, assetId: l.assetId, side: l.side, lots: l.lots, limitPrice: l.side === "buy" ? mark * (1 + slip) : mark * (1 - slip), reduceOnly: true };
    }));
  }
  const action = legs.length === 2 ? "Close both" : legs.length === 1 ? `Close ${legs[0].symbol}` : "Nothing to close";

  return (
    <li className={`pair state-${state}`}>
      <div className="pair-name"><i className="key key-long" />{pair.long.symbol} <span>over</span> <i className="key key-short" />{pair.short.symbol}</div>
      <div className="pair-pnl">{pnl === null ? "…" : usd(pnl)}<small>Estimated, before fees and funding</small></div>
      <p className="pair-state">{STATE_TEXT(pair)[state]}</p>
      <div className="pair-actions">
        {state === "closed" ? <button className="quiet" onClick={() => onForget(pair)}>Remove from list</button> : (
          <button className={state === "paired" ? "secondary" : "primary"} disabled={blocked || !legs.length} onClick={close}>
            {busyLabel ?? (canClose() ? action : `Simulate: ${action.toLowerCase()}`)}
          </button>
        )}
      </div>
    </li>
  );
}
