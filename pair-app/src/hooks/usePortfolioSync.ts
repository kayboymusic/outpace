import { useEffect } from "react";
import { accounts, storage } from "../app/services";
import { NETWORK } from "../config/environment";
import { createRepository, keys } from "../systems/persistence";
import { usePortfolioStore } from "../stores/portfolioStore";
import { useWalletStore } from "../stores/walletStore";

/** Mount once: loads the saved pairs scoped to the connected wallet's trading account, and clears them on disconnect. */
export function usePortfolioSync() {
  const address = useWalletStore((s) => s.account?.address ?? "");
  const attach = usePortfolioStore((s) => s.attach);
  useEffect(() => {
    attach(null);
    const store = storage;
    if (!address || !store) return;
    let live = true;
    accounts.traderAddress(address).then((account) => {
      if (live) attach(createRepository(store, { network: NETWORK, wallet: address, account }));
    }).catch(() => { /* address derivation is local; failure means an invalid address, so nothing to load */ });
    return () => { live = false; };
  }, [address, attach]);

  // Another tab opened, closed or sent a trade: pick up its saved state, so this tab can't trade over it.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      const repo = usePortfolioStore.getState().repo;
      if (repo && (e.key === keys.pairs(repo.scope) || e.key === keys.transactions(repo.scope))) usePortfolioStore.getState().reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
}
