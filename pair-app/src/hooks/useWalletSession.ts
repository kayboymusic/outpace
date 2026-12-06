import { useEffect, useRef } from "react";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { storage } from "../app/services";
import { keys } from "../systems/persistence";
import { connect, disconnect, onAccountsChange, reconnect, solanaAccount, watchWallets } from "../systems/wallet-account";
import { useWalletStore } from "../stores/walletStore";
import { useExecutionStore } from "../stores/executionStore";
import { events } from "../domain/events";
import { track } from "../systems/observability";

let connecting = false;

const remember = (name: string | null) => {
  try { if (name) storage?.setItem(keys.lastWallet, name); else storage?.removeItem(keys.lastWallet); } catch { /* private mode: no reconnect */ }
};
const remembered = () => { try { return storage?.getItem(keys.lastWallet) ?? null; } catch { return null; } };

/** Mount once (in the shell): finds wallets, reconnects the last one after a reload, and follows account switches inside it. */
export function useWalletWatcher() {
  const setWallets = useWalletStore((s) => s.setWallets);
  const wallets = useWalletStore((s) => s.wallets);
  const wallet = useWalletStore((s) => s.wallet);
  const tried = useRef(false);
  useEffect(() => watchWallets(setWallets), [setWallets]);
  useEffect(() => {
    // Extensions register a moment after load, so wait for the remembered wallet to appear, then try once.
    const w = !tried.current && wallets.find((x) => x.name === remembered());
    if (!w) return;
    tried.current = true;
    const adopt = (a: WalletAccount | null) => {
      if (a && !useWalletStore.getState().account) useWalletStore.getState().setSession(w, a);
      return !!a;
    };
    // Some wallets (MetaMask) restore an approved session on their own a moment after loading, and announce it.
    const off = onAccountsChange(w, (a) => { if (adopt(solanaAccount(a))) off(); });
    setTimeout(off, 5_000);
    reconnect(w).then((a) => { if (adopt(a)) off(); })
      .catch(() => { /* not approved any more: the Connect button stays */ });
  }, [wallets]);
  useEffect(() => (wallet ? onAccountsChange(wallet, (a) => useWalletStore.getState().setSession(wallet, a[0] ?? null)) : undefined), [wallet]);
}

export function useWalletSession() {
  const { wallets, wallet, account, setSession } = useWalletStore();
  const setNotice = useExecutionStore((s) => s.setNotice);
  return {
    wallets, wallet, account, address: account?.address ?? "",
    async connectTo(w: Wallet) {
      if (connecting) return; // a second request while the wallet is open can leave one stuck
      connecting = true;
      setNotice(null);
      try {
        const a = await connect(w);
        setSession(w, a);
        remember(w.name);
        events.emit({ type: "WALLET_CONNECTED", wallet: a.address });
        track("wallet_connected", { walletName: w.name });
      } catch { setNotice({ tone: "error", text: `${w.name} didn't connect. Open it and try again.` }); }
      finally { connecting = false; }
    },
    disconnect() {
      if (wallet) disconnect(wallet).catch(() => {});
      setSession(null, null);
      remember(null);
      events.emit({ type: "WALLET_DISCONNECTED" });
    },
  };
}
