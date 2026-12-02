import { useEffect, useMemo, useSyncExternalStore } from "react";
import { marketStream } from "../systems/market-data";

/** Live books for `books` and live prices for `stats`, from the one shared Phoenix stream. */
export function useLiveMarkets(books: string[], stats: string[]) {
  const bk = useMemo(() => [...new Set(books.filter(Boolean))].sort().join(","), [books]);
  const st = useMemo(() => [...new Set(stats.filter(Boolean))].sort().join(","), [stats]);
  useEffect(() => marketStream.watch(bk ? bk.split(",") : [], st ? st.split(",") : []), [bk, st]);
  return useSyncExternalStore(marketStream.subscribe, marketStream.getSnapshot);
}
