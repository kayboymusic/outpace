import { useQuery } from "@tanstack/react-query";
import { accounts } from "../app/services";
import { useWalletStore } from "../stores/walletStore";
import type { AccountSnapshot } from "../domain/contracts";

/**
 * The connected wallet's Phoenix trading account, read from the chain every 15s.
 * `account`: undefined while unknown, null when the wallet has no Phoenix account.
 * `failing`: the latest read failed (the last good snapshot, if any, is still returned).
 */
export function useTradingAccount(): { account: AccountSnapshot | null | undefined; failing: boolean; refresh: () => void; refreshing: boolean } {
  const address = useWalletStore((s) => s.account?.address ?? "");
  const q = useQuery({
    queryKey: ["account", address], queryFn: () => accounts.loadAccount(address), enabled: !!address,
    refetchInterval: 15_000, staleTime: 5_000,
  });
  return { account: address ? q.data : undefined, failing: q.isError, refresh: () => { void q.refetch(); }, refreshing: q.isFetching };
}
