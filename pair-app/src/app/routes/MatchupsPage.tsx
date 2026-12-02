import { Link } from "react-router";
import { CURATED_PAIRS } from "../../config/curated-pairs";
import { MatchupCard } from "../../components/matchups/MatchupCard";
import { Notice } from "../../components/ui/Notice";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { useTitle } from "../../hooks/useTitle";
import { resolveMatchups } from "../../systems/discovery";

/** `/` — public discovery (spec §5.1). */
export function MatchupsPage() {
  useTitle("");
  const { indexes, error } = useMarketRegistry();
  const groups = indexes ? resolveMatchups(CURATED_PAIRS, indexes) : null;
  return (
    <>
      <section className="compose">
        <h1>Back one market against another.</h1>
        <p className="sub">Pick a matchup, or build your own. Outpace buys the market you think will win and sells the one you think will lose, in one signature.</p>
        <p><Link className="primary-link" to="/trade">Build your own matchup</Link></p>
      </section>
      {error && !indexes && <Notice tone="error">{error}. Trying again in a few seconds.</Notice>}
      {!groups ? <p className="chart-empty">Loading matchups…</p> : groups.map((g) => (
        <section key={g.theme} className="matchup-group" aria-labelledby={`theme-${g.theme}`}>
          <h2 id={`theme-${g.theme}`}>{g.theme}</h2>
          <ul className="cards">{g.matchups.map((m) => <MatchupCard key={m.pair.id} view={m} />)}</ul>
        </section>
      ))}
      <p className="fine">Matchups are examples to explore, in editorial order. They aren't recommendations.</p>
    </>
  );
}
