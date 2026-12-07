import { useEffect, useRef } from "react";
import { RISK_POLICY } from "../../config/risk-policy";
import { useNow } from "../../hooks/useNow";
import { price, units, usd } from "../../shared/format";
import { reviewStatus, type TradeReview as Review } from "../../systems/trade-execution";
import { Notice } from "../ui/Notice";
import { MarketLogo } from "../ui/MarketLogo";

const sol = (lamports: number) => `${(lamports / 1e9).toFixed(6).replace(/0+$/, "")} SOL`;

/**
 * The last screen before the wallet opens (spec §5.3). Every figure comes from the simulated transaction's own quote.
 * Prices are held for a short time; after that the trade must be checked again.
 */
export function TradeReview({ review, live, busy, onConfirm, onCancel, onRefresh, demo = false }: {
  review: Review; live: boolean; busy: boolean; onConfirm: () => void; onCancel: () => void; onRefresh: () => void;
  /** A paper trade: the same screen, without the claims about simulation, the wallet and Solana fees. */
  demo?: boolean;
}) {
  const now = useNow(500);
  const status = reviewStatus(review, now, null);
  const f = review.figures;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [review]); // move focus here so keyboard and screen-reader users land on the review
  const title = review.kind === "open" ? "Review your trade" : `Review closing ${review.pair.long.symbol} / ${review.pair.short.symbol}`;

  return (
    <section className="review" aria-labelledby="review-title">
      <h3 id="review-title" ref={heading} tabIndex={-1}>{title}</h3>
      {demo ? <p className="fine">Checked against live Phoenix prices just now: both sides fill at these limits.</p>
        : <p className="fine">Simulated against Phoenix just now: {review.kind === "open" ? "both sides would fill" : "these positions would close"} at these limits.</p>}
      <dl>
        {f.legs.map((l) => (
          <div key={l.symbol}>
            <dt><MarketLogo symbol={l.symbol} tone={l.side === "buy" ? (review.kind === "open" ? "long" : "short") : review.kind === "open" ? "short" : "long"} />{l.side === "buy" ? "Buy" : "Sell"} {l.symbol}</dt>
            <dd>{units(l.units)} {l.symbol}{l.expectedPrice ? <> at about {price(l.expectedPrice)}</> : null}
              <small>{l.side === "buy" ? "No higher than" : "No lower than"} {price(l.limitPrice)}{l.usd !== null ? `, about ${usd(l.usd)}` : ""}</small></dd>
          </div>
        ))}
        {f.grossUsd !== null && <div><dt>Total exposure</dt><dd>{usd(f.grossUsd)}<small>Both sides added together</small></dd></div>}
        {review.kind === "open" && <div><dt>Margin</dt><dd>{f.estimatedMarginUsd === null ? "Checked by Phoenix" : `About ${usd(f.estimatedMarginUsd)}`}
          <small>{f.availableCollateralUsd === null ? "Available collateral is loading" : `${usd(f.availableCollateralUsd)} available${demo ? " in your practice balance" : " in Phoenix"}`}</small></dd></div>}
        {f.feesUsd !== null && <div><dt>Trading fees</dt><dd>{usd(f.feesUsd)}<small>Charged by Phoenix when the orders fill</small></dd></div>}
        {review.kind === "open" && f.fundingPerDayUsd === null && <div><dt>Funding</dt><dd>Unavailable<small>Funding rates hadn't loaded when this was checked</small></dd></div>}
        {f.fundingPerDayUsd !== null && <div><dt>Funding</dt><dd>{Math.abs(f.fundingPerDayUsd) < 0.005 ? "Less than $0.01 a day" : f.fundingPerDayUsd > 0 ? `You pay about ${usd(f.fundingPerDayUsd)} a day` : `You receive about ${usd(-f.fundingPerDayUsd)} a day`}<small>Estimate at today's rates</small></dd></div>}
        {!demo && <div><dt>Network fee</dt><dd>Up to {sol(review.prepared.maxNetworkFeeLamports)}<small>Paid to Solana even if the trade fails</small></dd></div>}
      </dl>

      {!status.ok ? (
        <>
          <Notice>Prices may have moved since this check. Refresh it to see current prices before signing.</Notice>
          <div className="review-actions">
            <button className="primary" onClick={onRefresh} disabled={busy}>Refresh review</button>
            <button className="quiet" onClick={onCancel}>Cancel</button>
          </div>
        </>
      ) : live ? (
        <div className="review-actions">
          <button className="primary go" onClick={onConfirm} disabled={busy} aria-describedby="review-timer">{demo ? "Confirm paper trade" : "Confirm and sign in wallet"}</button>
          <button className="quiet" onClick={onCancel} disabled={busy}>Cancel</button>
          <small id="review-timer" className="fine" aria-live="off">Prices held for {status.secondsLeft} {status.secondsLeft === 1 ? "second" : "seconds"}.</small>
        </div>
      ) : (
        <>
          <Notice tone="done">Simulation passed. Live trading is off, so there's nothing to sign and nothing was sent.</Notice>
          <div className="review-actions"><button className="secondary" onClick={onCancel}>Done</button></div>
        </>
      )}
      {!demo && <p className="fine">Your wallet will show this same transaction. Approve it only if it matches. Outpace holds prices for {RISK_POLICY.quoteLifetimeMs / 1000} seconds.</p>}
    </section>
  );
}
