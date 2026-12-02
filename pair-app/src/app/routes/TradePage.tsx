import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { GapChart } from "../../components/charts/GapChart";
import { PairHeadline } from "../../components/trading/PairHeadline";
import { TradePanel } from "../../components/trading/TradePanel";
import { Notice } from "../../components/ui/Notice";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { usePairHistory } from "../../hooks/usePairHistory";
import { useTitle } from "../../hooks/useTitle";
import { HISTORY_RANGES, type HistoryRange } from "../../systems/market-data";
import { resolvePair, tradePath } from "../../systems/market-registry";

/** `/trade/:long/:short` — public analysis; a wallet is needed only to trade (spec §5.2). */
export function TradePage() {
  const params = useParams();
  const longSym = (params.long ?? "").toUpperCase(), shortSym = (params.short ?? "").toUpperCase();
  useTitle(`${longSym} vs ${shortSym}`);
  const { indexes, error } = useMarketRegistry();
  const navigate = useNavigate();
  const [range, setRange] = useState<HistoryRange>("7D");
  const history = usePairHistory(longSym, shortSym, range);
  const go = (l: string, s: string) => navigate(tradePath(l, s), { replace: true });

  if (!indexes) return error ? <Notice tone="error">{error}. Trying again in a few seconds.</Notice> : <p className="chart-empty">Loading markets…</p>;
  const pair = resolvePair(indexes, longSym, shortSym);
  const headline = <PairHeadline long={longSym} short={shortSym} markets={indexes.tradable} onChange={go} />;

  if (!pair.ok) return (
    <section className="compose" aria-labelledby="thesis">
      {headline}
      <Notice>{pair.message}</Notice>
      <p><Link to="/trade">Choose other markets</Link></p>
    </section>
  );
  const { long, short } = pair;
  return (
    <>
      <section className="compose" aria-labelledby="thesis">
        {headline}
        <p className="sub">
          Buy {long.displayName}, sell {short.displayName}, in one signature. You make money if {long.symbol} does better than {short.symbol}, whichever way the market moves.
        </p>
        <p className="fine swap"><Link to={tradePath(short.symbol, long.symbol)}>Swap: I think {short.symbol} will beat {long.symbol}</Link></p>
      </section>

      <section className="history" aria-label="Price history">
        <div className="range" role="group" aria-label="Chart range">
          {HISTORY_RANGES.map((r) => <button key={r.id} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.id}</button>)}
        </div>
        {history.status === "loading" ? <div className="chart-empty">Loading price history…</div>
          : history.status === "error" ? <div className="chart-empty">Price history is unavailable right now. Live prices and trading still work.</div>
          : <GapChart buy={long.symbol} sell={short.symbol} points={history.points} rangeLabel={HISTORY_RANGES.find((r) => r.id === range)!.label} />}
      </section>

      <TradePanel key={`${long.id}/${short.id}`} long={long} short={short} />
    </>
  );
}
