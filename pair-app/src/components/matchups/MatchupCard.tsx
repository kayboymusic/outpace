import { Link } from "react-router";
import type { MatchupView } from "../../systems/discovery";
import { tradePath } from "../../systems/market-registry";

/** A curated matchup. The 24-hour gap and mini chart are added in the discovery milestone (DISC-03). */
export function MatchupCard({ view }: { view: MatchupView }) {
  const { pair } = view;
  const sentence = <span className="card-sentence"><b className="sym-long">{pair.longSymbol}</b> will beat <b className="sym-short">{pair.shortSymbol}</b></span>;
  if (!view.available) return (
    <li className="card unavailable">
      <h3>{pair.title}</h3>{sentence}
      <p className="card-desc">{pair.description}</p>
      <p className="card-reason">Not tradable here: {view.reason}</p>
    </li>
  );
  return (
    <li className="card">
      <h3><Link to={tradePath(pair.longSymbol, pair.shortSymbol)}>{pair.title}</Link></h3>{sentence}
      <p className="card-desc">{pair.description}</p>
    </li>
  );
}
