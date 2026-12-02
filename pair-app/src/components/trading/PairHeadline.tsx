import type { MarketDefinition } from "../../domain/contracts";
import { MarketSelector } from "./MarketSelector";

/** "I think [long] will beat [short]" — the headline is the form (spec §6). */
export function PairHeadline({ long, short, markets, onChange }: {
  long: string; short: string; markets: MarketDefinition[]; onChange: (long: string, short: string) => void;
}) {
  return (
    <h1 id="thesis" aria-label={`I think ${long} will beat ${short}`}>
      I think{" "}
      <MarketSelector label="Market you buy" tone="long" value={long} markets={markets} disabledSymbol={short} onChange={(s) => onChange(s, short)} />{" "}
      will beat{" "}
      <MarketSelector label="Market you sell" tone="short" value={short} markets={markets} disabledSymbol={long} onChange={(s) => onChange(long, s)} />
    </h1>
  );
}
