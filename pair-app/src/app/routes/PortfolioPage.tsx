import { useLiveMarkets } from "../../hooks/useLiveMarkets";
import { useNow } from "../../hooks/useNow";
import { useTitle } from "../../hooks/useTitle";
import { useTradeExecution } from "../../hooks/useTradeExecution";
import { useTradingAccount } from "../../hooks/useTradingAccount";
import { useWalletSession } from "../../hooks/useWalletSession";
import { PairPositionCard } from "../../components/portfolio/PairPositionCard";
import { Notice } from "../../components/ui/Notice";
import { useExecutionStore } from "../../stores/executionStore";
import { usePortfolioStore } from "../../stores/portfolioStore";

/** `/portfolio` — pairs tracked in this browser, checked against the chain (spec §5.5). */
export function PortfolioPage() {
  useTitle("Portfolio");
  const { account: walletAccount, wallets, connectTo } = useWalletSession();
  const { account } = useTradingAccount();
  const { pairs, pending, setPairs } = usePortfolioStore();
  const { step, busyPairId, notice } = useExecutionStore();
  const live = useLiveMarkets([], pairs.flatMap((p) => [p.long.symbol, p.short.symbol]));
  const now = useNow();
  const execute = useTradeExecution();
  const busyLabel = step === "checking" ? "Checking the trade…" : step === "signing" ? "Approve in your wallet" : step === "sending" ? "Sending to Solana…" : null;

  if (!walletAccount) return (
    <section className="compose">
      <h1>Your pairs</h1>
      <p className="sub">Connect the wallet you trade with to see the pairs you opened with Outpace.</p>
      {wallets.length ? <div className="connect">{wallets.map((w) => <button key={w.name} className="primary" onClick={() => connectTo(w)}><img src={w.icon} alt="" width={20} height={20} />Connect {w.name}</button>)}</div>
        : <Notice>No Solana wallet found. On a computer, install Phantom or Solflare. On a phone, open this page in your wallet app's browser.</Notice>}
    </section>
  );

  return (
    <section className="pairs" aria-labelledby="pairs-title">
      <h1 id="pairs-title">Your pairs</h1>
      {pending && <Notice>{pending.kind === "open" ? "Opening" : "Closing"} {pending.pair.long.symbol} / {pending.pair.short.symbol}. Waiting for Solana to confirm…</Notice>}
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {account === null && <Notice>This wallet doesn't have a Phoenix account yet.</Notice>}
      {!pairs.length ? <p className="sub">You haven't opened any pairs from this browser yet.</p> : (
        <ul>
          {pairs.map((p) => (
            <PairPositionCard key={p.id} pair={p} positions={account ? account.positions : null} stats={live.stats} now={now}
              busy={step !== "idle" || !!pending} busyLabel={busyPairId === p.id ? busyLabel : null}
              onClose={(pair, orders) => void execute("close", pair, orders)}
              onForget={(pair) => setPairs(pairs.filter((x) => x.id !== pair.id))} />
          ))}
        </ul>
      )}
      <p className="fine">Your pairs are saved in this browser only. On another device, manage the positions directly on Phoenix.</p>
    </section>
  );
}
