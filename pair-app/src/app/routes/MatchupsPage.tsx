import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CURATED_PAIRS } from "../../config/curated-pairs";
import { MatchupCard } from "../../components/matchups/MatchupCard";
import { Notice } from "../../components/ui/Notice";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { useTitle } from "../../hooks/useTitle";
import { filterMatchups, resolveMatchups } from "../../systems/discovery";

/** `/matchups` — public discovery (spec §5.1). Filters live in the URL so they survive reloads and can be shared. */
export function MatchupsPage() {
  useTitle("Matchups");
  const { indexes, error } = useMarketRegistry();
  const [params, setParams] = useSearchParams();
  // Component state is the source of truth; the URL mirrors it. Router updates can be built from a
  // stale render, so writing the URL directly let a quick click-then-type resurrect an old filter.
  const [filter, setFilter] = useState(() => ({ theme: params.get("theme"), query: params.get("q") ?? "" }));
  const { theme, query } = filter;
  useEffect(() => {
    const next = new URLSearchParams();
    if (theme) next.set("theme", theme);
    if (query) next.set("q", query);
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [theme, query]); // eslint-disable-line react-hooks/exhaustive-deps -- params is the output here, not an input
  const all = useMemo(() => (indexes ? resolveMatchups(CURATED_PAIRS, indexes) : null), [indexes]);
  const shown = all ? filterMatchups(all, { theme, query }) : null;

  const set = (key: "theme" | "q", value: string | null) =>
    setFilter((f) => (key === "theme" ? { ...f, theme: value } : { ...f, query: value ?? "" }));

  return (
    <>
      <section className="compose">
        <h1>Back one market against another.</h1>
        <p className="sub">Pick a matchup, or build your own. Outpace buys the market you think will win and sells the one you think will lose, in one signature.</p>
        <p><Link className="primary-link" to="/trade">Build your own matchup</Link></p>
      </section>

      {all && (
        <div className="filters">
          <div className="segmented" role="group" aria-label="Filter by theme">
            <button type="button" aria-pressed={!theme} onClick={() => set("theme", null)}>All</button>
            {all.map((g) => <button key={g.theme} type="button" aria-pressed={theme === g.theme} onClick={() => set("theme", g.theme)}>{g.theme}</button>)}
          </div>
          <label className="search">
            <span className="visually-hidden">Search matchups</span>
            <input type="search" placeholder="Search by name or symbol" value={query} onChange={(e) => set("q", e.target.value || null)} />
          </label>
        </div>
      )}

      {error && !indexes && <Notice tone="error">{error}. Trying again in a few seconds.</Notice>}
      {!shown ? <p className="chart-empty">Loading matchups…</p>
        : !shown.length ? (
          <div className="empty">
            <p>No matchups match {query ? `"${query}"` : "this filter"}.</p>
            <p><Link to="/trade">Build your own matchup</Link> from any of Phoenix's markets.</p>
          </div>
        ) : shown.map((g) => (
          <section key={g.theme} className="matchup-group" aria-labelledby={`theme-${g.theme}`}>
            <h2 id={`theme-${g.theme}`}>{g.theme}</h2>
            <ul className="cards">{g.matchups.map((m) => <MatchupCard key={m.pair.id} view={m} />)}</ul>
          </section>
        ))}
      <p className="fine">Matchups are examples to explore, in editorial order. They aren't recommendations. Charts use Phoenix mark prices; past moves don't predict future ones.</p>
    </>
  );
}
