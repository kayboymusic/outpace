import { useQuery } from "@tanstack/react-query";
import { rpc } from "../app/services";
import { fetchTraderState } from "../infrastructure/phoenix/trader-state-adapter";
import { useWalletStore } from "../stores/walletStore";

/** Phoenix's view of the connected account: capabilities, margin and resting orders. Refreshed every 15s. */
export function useTraderState() {
  const address = useWalletStore((s) => s.account?.address ?? "");
  const q = useQuery({ queryKey: ["traderState", address], queryFn: () => fetchTraderState(address), enabled: !!address, refetchInterval: 15_000, staleTime: 5_000 });
  return address ? q.data : undefined;
}

/** The wallet's SOL balance in lamports, for the network-fee check (RISK-010). */
export function useSolBalance() {
  const address = useWalletStore((s) => s.account?.address ?? "");
  const q = useQuery({
    queryKey: ["solBalance", address], enabled: !!address, refetchInterval: 15_000, staleTime: 5_000,
    queryFn: async () => Number((await rpc<{ value: number }>("getBalance", [address, { commitment: "confirmed" }])).value),
  });
  return address ? q.data : undefined;
}
