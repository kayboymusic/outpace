import { useWalletSession } from "../../hooks/useWalletSession";
import { shortAddress } from "../../shared/format";

/** Header wallet control. Connecting only identifies you; every trade still needs its own approval. */
export function WalletButton() {
  const { wallets, account, connectTo, disconnect } = useWalletSession();
  if (account) return (
    <details className="menu">
      <summary className="secondary small who-chip" title={account.address}><i className="who-dot" aria-hidden="true" />{shortAddress(account.address)}</summary>
      <div className="menu-list">
        <button className="quiet" onClick={disconnect}>Disconnect</button>
      </div>
    </details>
  );
  if (!wallets.length) return <span className="who muted" title="Install Phantom or Solflare, or open this page in your wallet app's browser.">No wallet found</span>;
  if (wallets.length === 1) return <button className="secondary small" onClick={() => connectTo(wallets[0])}>Connect {wallets[0].name}</button>;
  return (
    <details className="menu">
      <summary className="secondary small">Connect wallet</summary>
      <div className="menu-list">
        {wallets.map((w) => <button key={w.name} className="quiet" onClick={() => connectTo(w)}><img src={w.icon} alt="" width={18} height={18} />{w.name}</button>)}
      </div>
    </details>
  );
}
