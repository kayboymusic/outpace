import type { MarketCategory, MarketDefinition } from "../../domain/contracts";
import { MarketLogo } from "../ui/MarketLogo";

const GROUPS: [MarketCategory, string][] = [["equity", "Stocks"], ["index", "Index funds"], ["crypto", "Crypto"], ["commodity", "Commodities"], ["forex", "Currencies"]];

/**
 * A market picker that reads as part of the headline sentence (MATCH-02).
 * A real <select> underneath keeps it accessible and native on phones. Only tradable markets are offered.
 */
export function MarketSelector({ label, value, markets, disabledSymbol, onChange, tone }: {
  label: string; value: string; markets: MarketDefinition[]; disabledSymbol?: string; onChange: (s: string) => void; tone: "long" | "short";
}) {
  return (
    <span className={`word word-${tone}`}>
      {value && <MarketLogo symbol={value} size="0.74em" />}<span aria-hidden="true">{value || "…"}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {!markets.some((m) => m.symbol === value) && <option value={value}>{value}</option>}
        {GROUPS.map(([k, name]) => {
          const list = markets.filter((m) => m.category === k);
          return list.length ? (
            <optgroup key={k} label={name}>
              {list.map((m) => <option key={m.symbol} value={m.symbol} disabled={m.symbol === disabledSymbol}>{m.symbol} ({m.displayName})</option>)}
            </optgroup>
          ) : null;
        })}
      </select>
    </span>
  );
}
