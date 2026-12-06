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

/** Reconnects without a prompt, only if the user already approved this site in the wallet; otherwise null. */
export async function reconnect(wallet: Wallet): Promise<WalletAccount | null> {
  return pick(await (wallet.features[StandardConnect] as any).connect({ silent: true }));
}

const pick = ({ accounts }: { accounts: readonly WalletAccount[] }) => accounts.find((a) => a.chains.includes(CHAIN)) ?? accounts[0] ?? null;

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
