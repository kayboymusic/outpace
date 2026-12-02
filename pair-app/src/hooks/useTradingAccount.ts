import { useQuery } from "@tanstack/react-query";
import { accounts } from "../app/services";
import { useWalletStore } from "../stores/walletStore";
import type { AccountSnapshot } from "../domain/contracts";

/** `undefined` while loading, `null` when the wallet has no Phoenix account. Refreshed every 15s. */
export function useTradingAccount(): { account: AccountSnapshot | null | undefined; refresh: () => void } {
  const address = useWalletStore((s) => s.account?.address ?? "");
  const q = useQuery({
    queryKey: ["account", address], queryFn: () => accounts.loadAccount(address), enabled: !!address,
    refetchInterval: 15_000, staleTime: 5_000,
  });
  return { account: address ? q.data : undefined, refresh: () => { void q.refetch(); } };
}
