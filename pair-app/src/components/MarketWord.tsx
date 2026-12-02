import type { Market } from "../lib/data";

const GROUPS: [string, string][] = [["equities", "Stocks and funds"], ["crypto", "Crypto"], ["commodities", "Commodities"], ["fx", "Currencies"], ["other", "Other"]];

/** A market picker that reads as part of the sentence. A real <select> underneath keeps it accessible and native on phones. */
export function MarketWord({ label, value, markets, disabledSymbol, onChange, tone }: {
  label: string; value: string; markets: Market[]; disabledSymbol?: string; onChange: (s: string) => void; tone: "buy" | "sell";
}) {
  const group = (m: Market) =>
    ["equities", "crypto", "commodities"].includes(m.assetClass) ? m.assetClass : /^[A-Z]{6}$/.test(m.symbol) ? "fx" : "other";
  return (
    <span className={`word word-${tone}`}>
      <span aria-hidden="true">{value || "…"}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {GROUPS.map(([k, name]) => {
          const list = markets.filter((m) => group(m) === k);
          return list.length ? (
            <optgroup key={k} label={name}>
              {list.map((m) => <option key={m.symbol} value={m.symbol} disabled={m.symbol === disabledSymbol}>{m.symbol} ({m.name})</option>)}
            </optgroup>
          ) : null;
        })}
      </select>
    </span>
  );
}
