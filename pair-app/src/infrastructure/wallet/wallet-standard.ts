import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { StandardConnect, StandardDisconnect, StandardEvents } from "@wallet-standard/features";
import { SolanaSignTransaction } from "@solana/wallet-standard-features";

const CHAIN = "solana:mainnet";
const usable = (w: Wallet) => SolanaSignTransaction in w.features && StandardConnect in w.features && w.chains.includes(CHAIN);

/** Wallets that announce themselves through Wallet Standard (extensions and in-app browsers). */
export function watchWallets(onChange: (w: Wallet[]) => void): () => void {
  const api = getWallets();
  const emit = () => onChange(api.get().filter(usable));
  emit();
  const offs = [api.on("register", emit), api.on("unregister", emit)];
  return () => offs.forEach((off) => off());
}

export async function connect(wallet: Wallet): Promise<WalletAccount> {
  const account = pick(await (wallet.features[StandardConnect] as any).connect());
  if (!account) throw new Error("The wallet didn't share an account.");
  return account;
}

/**
 * Wallets known to honour `connect({ silent: true })`: no prompt unless this site is already approved. Others ignore
 * `silent` and prompt (MetaMask opens an approval request), which on page load leaves a request pending that blocks
 * the user's own Connect click. Those are only reconnected from a session they restore by themselves.
 */
const SILENT_CONNECT = new Set(["Phantom", "Solflare", "Backpack"]);

/** Reconnects without ever prompting: the wallet's restored session, or a silent connect where that's safe. Otherwise null. */
export async function reconnect(wallet: Wallet): Promise<WalletAccount | null> {
  const restored = solanaAccount(wallet.accounts);
  if (restored || !SILENT_CONNECT.has(wallet.name)) return restored;
  return solanaAccount((await (wallet.features[StandardConnect] as any).connect({ silent: true })).accounts);
}

export const solanaAccount = (accounts: readonly WalletAccount[]) => accounts.find((a) => a.chains.includes(CHAIN)) ?? accounts[0] ?? null;
const pick = ({ accounts }: { accounts: readonly WalletAccount[] }) => solanaAccount(accounts);

export async function disconnect(wallet: Wallet) {
  await (wallet.features[StandardDisconnect] as any)?.disconnect?.();
}

/** Calls back when the user switches or removes accounts inside the wallet. */
export function onAccountsChange(wallet: Wallet, cb: (accounts: readonly WalletAccount[]) => void): () => void {
  const events = wallet.features[StandardEvents] as any;
  return events?.on ? events.on("change", (p: { accounts?: readonly WalletAccount[] }) => p.accounts && cb(p.accounts)) : () => {};
}

export async function signTransaction(wallet: Wallet, account: WalletAccount, transaction: Uint8Array): Promise<Uint8Array> {
  const [out] = await (wallet.features[SolanaSignTransaction] as any).signTransaction({ account, transaction, chain: CHAIN });
  return out.signedTransaction as Uint8Array;
}
