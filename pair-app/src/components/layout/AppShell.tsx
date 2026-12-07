import { NavLink, Outlet } from "react-router";
import { TRADING_MODE_NOTICE, tradingMode } from "../../config/feature-flags";
import { usePortfolioSync } from "../../hooks/usePortfolioSync";
import { useTransactionMonitor } from "../../hooks/useTradeExecution";
import { useWalletWatcher } from "../../hooks/useWalletSession";
import { ThemeControl } from "./ThemeControl";
import { WalletButton } from "./WalletButton";

/** Shared layout (SYS-01). Also runs the always-on watchers: wallets, saved pairs and unresolved trades. */
export function AppShell() {
  useWalletWatcher();
  usePortfolioSync();
  useTransactionMonitor();
  const modeNotice = TRADING_MODE_NOTICE[tradingMode];
  return (
    <div className="page">
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <NavLink className="brand" to="/" aria-label="Outpace home" end>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 22 13 13l5 4 9-10" /><path className="b" d="M5 26h22" /></svg>Outpace
        </NavLink>
        <nav aria-label="Main">
          <NavLink to="/matchups">Matchups</NavLink>
          <NavLink to="/portfolio">Portfolio</NavLink>
          <NavLink to="/how-it-works">How it works</NavLink>
        </nav>
        <div className="top-actions">
          <ThemeControl />
          <WalletButton />
        </div>
      </header>
      {modeNotice && <p className="mode-banner" role="status">{modeNotice}</p>}
      <main id="main"><Outlet /></main>
      <footer>
        <p>Outpace is a hackathon prototype. It isn't audited, so keep amounts small. Phoenix isn't available in the US or sanctioned countries; check its terms before you trade. Trading with leverage can lose more than you expect, and nothing here is financial advice.</p>
      </footer>
    </div>
  );
}
