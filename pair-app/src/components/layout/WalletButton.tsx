import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useWalletSession } from "../../hooks/useWalletSession";
import { shortAddress } from "../../shared/format";

/** Header wallet control. Connecting only identifies you; every trade still needs its own approval. */
export function WalletButton() {
  const { wallets, account, connectTo, disconnect } = useWalletSession();
  // Separate keys, so connecting or disconnecting mounts a fresh, closed menu instead of reusing the open one.
  if (account) return (
    <Menu key="account" label={<><i className="who-dot" aria-hidden="true" />{shortAddress(account.address)}</>} buttonClass="who-chip" title={account.address}>
      {(close) => <button role="menuitem" className="quiet" onClick={() => { close(); disconnect(); }}>Disconnect</button>}
    </Menu>
  );
  if (!wallets.length) return <span className="who muted" title="Install Phantom or Solflare, or open this page in your wallet app's browser.">No wallet found</span>;
  if (wallets.length === 1) return <button className="secondary small" onClick={() => connectTo(wallets[0])}>Connect {wallets[0].name}</button>;
  return (
    <Menu key="connect" label="Connect wallet">
      {(close) => wallets.map((w) => (
        <button key={w.name} role="menuitem" className="quiet" onClick={() => { close(); void connectTo(w); }}><img src={w.icon} alt="" width={18} height={18} />{w.name}</button>
      ))}
    </Menu>
  );
}

/** A button that opens a small menu below it. Closed until clicked; closes on a choice, a click elsewhere, or Escape. */
function Menu({ label, title, buttonClass = "", children }: { label: ReactNode; title?: string; buttonClass?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    root.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  return (
    <div className="menu" ref={root}>
      <button ref={button} className={`secondary small ${buttonClass}`} title={title} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {label}<svg className="menu-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3" /></svg>
      </button>
      {open && <div className="menu-list" role="menu" id={id}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
