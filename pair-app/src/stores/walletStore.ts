import { create } from "zustand";
import type { Wallet, WalletAccount } from "@wallet-standard/base";

export const useWalletStore = create<{
  wallets: Wallet[]; wallet: Wallet | null; account: WalletAccount | null;
  setWallets: (w: Wallet[]) => void; setSession: (wallet: Wallet | null, account: WalletAccount | null) => void;
}>((set) => ({
  wallets: [], wallet: null, account: null,
  setWallets: (wallets) => set({ wallets }),
  setSession: (wallet, account) => set({ wallet, account }),
}));
