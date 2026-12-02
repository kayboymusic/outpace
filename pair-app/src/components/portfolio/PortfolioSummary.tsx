import type { PortfolioSummary as Summary } from "../../systems/portfolio";
import { usd } from "../../shared/format";

/** Totals across active pairs (PORT-03). Unavailable figures show as such, never as $0. */
export function PortfolioSummary({ s, checkedAt, failing, refreshing, onRefresh }: {
  s: Summary; checkedAt: number | null; failing: boolean; refreshing: boolean; onRefresh: () => void;
}) {
  const v = (x: number | null) => (x === null ? "Unavailable" : usd(x));
  const ago = checkedAt === null ? null : Math.max(0, Math.round((Date.now() - checkedAt) / 1000));
  return (
    <section className="summary-strip" aria-label="Portfolio summary">
      <dl>
        <div><dt>Total exposure</dt><dd>{v(s.grossExposureUsd)}</dd></div>
        <div><dt>Net exposure</dt><dd>{v(s.netExposureUsd)}<small>Long value minus short value</small></dd></div>
        <div><dt>Estimated P&amp;L</dt><dd>{v(s.unrealizedPnlUsd)}<small>Before fees and funding</small></dd></div>
        <div><dt>Pairs</dt><dd>{s.openPairCount} open{s.unhedgedPairCount ? `, ${s.unhedgedPairCount} one-sided` : ""}{s.conflictingPairCount ? `, ${s.conflictingPairCount} changed` : ""}</dd></div>
      </dl>
      <p className="fine">
        {failing ? "Couldn't reach Solana to check positions. Showing the last check." : ago === null ? "Checking positions…" : `Positions checked on-chain ${ago < 5 ? "just now" : `${ago} seconds ago`}.`}{" "}
        <button className="quiet small" onClick={onRefresh} disabled={refreshing}>{refreshing ? "Checking…" : "Check again"}</button>
      </p>
    </section>
  );
}
