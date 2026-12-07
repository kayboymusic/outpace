import { useState, type CSSProperties } from "react";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";

/** Phoenix logos drawn in white on a transparent background: they need a dark tile to be seen. */
const DARK_TILE = new Set(["AAPL", "XRP", "WLD", "LIT", "XLM", "NEAR", "TAO", "MEGA", "SKR"]);

/**
 * A market's logo from Phoenix, in a round tile. Decorative: the symbol is always written next to it.
 * `tone` adds a ring in the buy (blue) or sell (orange) colour. Falls back to the symbol's first letter.
 */
export function MarketLogo({ symbol, size = 20, tone }: { symbol: string; size?: number | string; tone?: "long" | "short" }) {
  const { indexes } = useMarketRegistry();
  const key = symbol.toUpperCase();
  const uri = indexes?.bySymbol.get(key)?.logoUri ?? null;
  const [failed, setFailed] = useState<string | null>(null);
  const style = { "--logo": typeof size === "number" ? `${size}px` : size } as CSSProperties;
  return (
    <span className={`mlogo${DARK_TILE.has(key) ? " mlogo-dark" : ""}${tone ? ` mlogo-${tone}` : ""}`} style={style} aria-hidden="true">
      {uri && uri !== failed
        ? <img src={uri} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(uri)} />
        : <span>{symbol.slice(0, /^k[A-Z]/.test(symbol) ? 2 : 1)}</span>}
    </span>
  );
}

/** Two logos overlapping: the market you buy in front of the one you sell. */
export function MarketPair({ long, short, size = 26 }: { long: string; short: string; size?: number }) {
  return <span className="mlogo-pair"><MarketLogo symbol={long} size={size} /><MarketLogo symbol={short} size={size} /></span>;
}
