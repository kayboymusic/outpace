import { Link } from "react-router";
import type { MatchupView } from "../../systems/discovery";
import { tradePath } from "../../systems/market-registry";
import { summarizeGap } from "../../systems/pair-analytics";
import { gapPoints, signedPct } from "../../shared/format";
import { usePairHistory } from "../../hooks/usePairHistory";
import { GapSparkline } from "../charts/GapSparkline";
import { MarketLogo, MarketPair } from "../ui/MarketLogo";
import { isDemoPair } from "../../systems/demo";

const Sentence = ({ long, short }: { long: string; short: string }) => (
  <span className="card-sentence"><MarketLogo symbol={long} size="0.9em" /><b className="sym-long">{long}</b> will beat <MarketLogo symbol={short} size="0.9em" /><b className="sym-short">{short}</b></span>
);

/** A curated matchup with its last-24-hours gap (DISC-03). The whole card links to the trade page. */
export function MatchupCard({ view }: { view: MatchupView }) {
  const { pair } = view;
  if (!view.available) return (
    <li className="card unavailable">
      <div className="card-head"><MarketPair long={pair.longSymbol} short={pair.shortSymbol} /><h3>{pair.title}</h3></div>
      <Sentence long={pair.longSymbol} short={pair.shortSymbol} />
      <p className="card-desc">{pair.description}</p>
      <p className="card-reason">Not tradable here: {view.reason}</p>
    </li>
  );
  return (
    <li className="card">
      <div className="card-head"><MarketPair long={pair.longSymbol} short={pair.shortSymbol} /><h3><Link to={tradePath(pair.longSymbol, pair.shortSymbol)}>{pair.title}</Link></h3>
        {isDemoPair(pair.longSymbol, pair.shortSymbol) && <span className="demo-chip" title="Try the whole flow with a sample account. Nothing is sent.">Demo</span>}</div>
      <Sentence long={pair.longSymbol} short={pair.shortSymbol} />
      <CardGap long={pair.longSymbol} short={pair.shortSymbol} />
      <p className="card-desc">{pair.description}</p>
    </li>
  );
}

function CardGap({ long, short }: { long: string; short: string }) {
  const history = usePairHistory(long, short, "1D");
  if (history.status === "loading") return <div className="card-gap"><div className="sparkline-skeleton" aria-hidden="true" /><p className="card-verdict muted">Loading the last 24 hours…</p></div>;
  const summary = history.status === "ready" ? summarizeGap(history.points) : null;
  if (!summary || history.status !== "ready" || !history.points) return <div className="card-gap"><p className="card-verdict muted">Price history unavailable right now.</p></div>;
  const verdict = summary.leader === "level" ? "Level over the last 24 hours"
    : `${summary.leader === "long" ? long : short} ahead by ${gapPoints(summary.gapPercentagePoints)} in 24 hours`;
  return (
    <div className="card-gap">
      <GapSparkline points={history.points} />
      <p className="card-verdict"><b>{verdict}</b><span>{long} {signedPct(summary.longReturnPct)}, {short} {signedPct(summary.shortReturnPct)}</span></p>
    </div>
  );
}
