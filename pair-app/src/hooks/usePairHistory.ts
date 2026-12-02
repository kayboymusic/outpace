import { useQueries } from "@tanstack/react-query";
import { fetchHistory, type HistoryRange } from "../systems/market-data";
import { alignSeries, toGapPoints } from "../systems/pair-analytics";

/** Each market's history is cached once per range and shared by every pair that uses it. */
export function usePairHistory(longSymbol: string, shortSymbol: string, range: HistoryRange) {
  const symbols = [...new Set([longSymbol, shortSymbol].filter(Boolean))]; // one query per market, even if both sides match
  const results = useQueries({
    queries: symbols.map((symbol) => ({ queryKey: ["history", symbol, range], queryFn: () => fetchHistory(symbol, range), staleTime: 60_000 })),
  });
  if (symbols.length < 2) return { status: "ready" as const, points: null };
  const [a, b] = results;
  if (a.isPending || b.isPending) return { status: "loading" as const };
  if (a.isError || b.isError || !a.data || !b.data) return { status: "error" as const };
  return { status: "ready" as const, points: toGapPoints(alignSeries(a.data, b.data)) };
}
