import { readFileSync } from "node:fs";
import { normalizeMarkets } from "../../src/infrastructure/phoenix/market-adapter";
import { buildIndexes } from "../../src/systems/market-registry";

/** Phoenix's market list as captured on 2 Dec 2026 (trimmed), so tests don't depend on the network. */
export const rawMarkets = JSON.parse(readFileSync(new URL("../fixtures/markets.json", import.meta.url), "utf8")).markets;
export const markets = normalizeMarkets(rawMarkets);
export const indexes = buildIndexes(markets);
export const market = (symbol: string) => indexes.bySymbol.get(symbol)!;
