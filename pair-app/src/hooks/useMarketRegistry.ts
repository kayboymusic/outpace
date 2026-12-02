import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { buildIndexes, fetchMarkets } from "../systems/market-registry";

export function useMarketRegistry() {
  const q = useQuery({ queryKey: ["markets"], queryFn: fetchMarkets, staleTime: 5 * 60_000, refetchInterval: 5 * 60_000, retry: Infinity });
  const indexes = useMemo(() => (q.data ? buildIndexes(q.data) : null), [q.data]);
  return { indexes, error: q.error ? (q.error as Error).message : null, loading: q.isPending };
}
