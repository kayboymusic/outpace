import { useEffect } from "react";
import type { Wallet } from "@wallet-standard/base";
import { connect, disconnect, onAccountsChange, watchWallets } from "../systems/wallet-account";
import { useWalletStore } from "../stores/walletStore";
import { useExecutionStore } from "../stores/executionStore";
import { events } from "../domain/events";
import { track } from "../systems/observability";

/** Mount once (in the shell): finds wallets and follows account switches inside the connected wallet. */
export function useWalletWatcher() {
  const setWallets = useWalletStore((s) => s.setWallets);
  const wallet = useWalletStore((s) => s.wallet);
  useEffect(() => watchWallets(setWallets), [setWallets]);
  useEffect(() => (wallet ? onAccountsChange(wallet, (a) => useWalletStore.getState().setSession(wallet, a[0] ?? null)) : undefined), [wallet]);
}

export function useWalletSession() {
  const { wallets, wallet, account, setSession } = useWalletStore();
  const setNotice = useExecutionStore((s) => s.setNotice);
  return {
    wallets, wallet, account, address: account?.address ?? "",
    async connectTo(w: Wallet) {
      setNotice(null);
      try {
        const a = await connect(w);
        setSession(w, a);
        events.emit({ type: "WALLET_CONNECTED", wallet: a.address });
        track("wallet_connected", { walletName: w.name });
      } catch { setNotice({ tone: "error", text: `${w.name} didn't connect. Open it and try again.` }); }
    },
    disconnect() {
      if (wallet) disconnect(wallet).catch(() => {});
      setSession(null, null);
      events.emit({ type: "WALLET_DISCONNECTED" });
    },
  };
}
