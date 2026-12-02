import { useState } from "react";
import { useNavigate } from "react-router";
import { PairHeadline } from "../../components/trading/PairHeadline";
import { Notice } from "../../components/ui/Notice";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { useTitle } from "../../hooks/useTitle";
import { resolvePair, tradePath } from "../../systems/market-registry";

/** `/trade` — custom pair builder: finish the sentence, then compare. */
export function TradeBuilderPage() {
  useTitle("Build a matchup");
  const { indexes, error } = useMarketRegistry();
  const [pair, setPair] = useState({ long: "NVDA", short: "AMD" });
  const navigate = useNavigate();
  const check = indexes ? resolvePair(indexes, pair.long, pair.short) : null;
  return (
    <section className="compose" aria-labelledby="thesis">
      <PairHeadline long={pair.long} short={pair.short} markets={indexes?.tradable ?? []} onChange={(long, short) => setPair({ long, short })} />
      <p className="sub">Choose the market you think will do better, then the one you think will do worse.</p>
      {error && !indexes && <Notice tone="error">{error}. Trying again in a few seconds.</Notice>}
      {check && !check.ok && <Notice>{check.message}</Notice>}
      <p><button className="primary" disabled={!check?.ok} onClick={() => navigate(tradePath(pair.long, pair.short))}>Compare {pair.long} and {pair.short}</button></p>
    </section>
  );
}
