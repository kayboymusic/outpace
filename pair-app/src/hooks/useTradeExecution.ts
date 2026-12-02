import { useCallback, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { preparer, rpc, storage } from "../app/services";
import { canClose, canOpen } from "../config/feature-flags";
import type { OrderIntent, PairRecord, PendingExecution } from "../domain/contracts";
import { AppError, userMessage } from "../domain/errors";
import { events } from "../domain/events";
import { canSave } from "../infrastructure/storage/local-storage";
import { track } from "../systems/observability";
import { checkOutcome, sendAndConfirm, signatureOf, type Outcome } from "../systems/transaction-lifecycle";
import { signTransaction } from "../systems/wallet-account";
import { useExecutionStore } from "../stores/executionStore";
import { usePortfolioStore } from "../stores/portfolioStore";
import { useWalletStore } from "../stores/walletStore";

/** Record a definite outcome. Returns false while it is still unknown, so the caller keeps waiting. */
function useFinish() {
  const qc = useQueryClient();
  return useCallback((p: PendingExecution, outcome: Outcome): boolean => {
    if (outcome.status === "unknown") return false;
    const { pairs, setPairs, setPending } = usePortfolioStore.getState();
    const { setNotice } = useExecutionStore.getState();
    const name = `${p.pair.long.symbol} / ${p.pair.short.symbol}`;
    if (outcome.status === "confirmed") {
      if (p.kind === "open") setPairs([...pairs.filter((x) => x.id !== p.pair.id), p.pair]);
      else setPairs(pairs.map((x) => (x.id === p.pair.id ? { ...x, closingSignatures: [...x.closingSignatures, p.signature] } : x)));
      setNotice({ tone: "done", text: p.kind === "open" ? `Pair opened: bought ${p.pair.long.symbol}, sold ${p.pair.short.symbol}.` : `Closed ${name}.` });
      events.emit({ type: p.kind === "open" ? "PAIR_OPENED" : "PAIR_CLOSED", pairId: p.pair.id });
      track(p.kind === "open" ? "pair_opened" : "pair_closed");
    } else {
      setNotice({ tone: "error", text: outcome.status === "expired" ? "The trade expired before it reached Solana. Nothing was traded." : `${outcome.message} Nothing was traded.` });
      events.emit({ type: outcome.status === "expired" ? "TRANSACTION_EXPIRED" : "TRANSACTION_FAILED", signature: p.signature });
    }
    setPending(null);
    void qc.invalidateQueries({ queryKey: ["account"] }); // reconcile against the chain
    return true;
  }, [qc]);
}

/** Mount once (in the shell): resumes any trade that was sent but not confirmed, including after a reload (EXEC-09). */
export function useTransactionMonitor() {
  const pending = usePortfolioStore((s) => s.pending);
  const step = useExecutionStore((s) => s.step);
  const finish = useFinish();
  useEffect(() => {
    if (!pending || step !== "idle") return; // an in-flight send is already being watched
    let live = true, t: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const outcome = await checkOutcome(rpc, pending.signature, pending.lastValidBlockHeight);
      if (live && !finish(pending, outcome)) t = setTimeout(poll, 5_000);
    };
    t = setTimeout(poll, 1_000);
    return () => { live = false; clearTimeout(t); };
  }, [pending, step, finish]);
}

export function useTradeExecution() {
  const finish = useFinish();
  const { setStep, setBusyPair, setNotice } = useExecutionStore.getState();

  return useCallback(async (kind: "open" | "close", pair: PairRecord, orders: OrderIntent[]) => {
    const { wallet, account } = useWalletStore.getState();
    if (!wallet || !account) return;
    if (usePortfolioStore.getState().pending) return; // one unresolved financial action at a time
    const live = kind === "open" ? canOpen() : canClose();
    if (live && !canSave(storage)) {
      setNotice({ tone: "error", text: "This browser won't let the app save your pairs, so trading is turned off. Turn off private browsing or allow site storage." });
      return;
    }
    setNotice(null); setStep("checking"); setBusyPair(kind === "close" ? pair.id : null);
    track("trade_preparation_started", { kind });
    try {
      const prepared = await preparer.prepare(account.address, orders);
      track("simulation_succeeded", { kind, unitsConsumed: prepared.unitsConsumed });
      if (!live) {
        setNotice({ tone: "done", text: `Simulation passed: Phoenix would ${kind === "open" ? "fill both sides" : "close these positions"} at your limits. Live trading is off, so nothing was signed or sent.` });
        return;
      }
      setStep("signing");
      track("signature_requested", { kind });
      const signed = await signTransaction(wallet, account, prepared.transaction);
      const signature = signatureOf(signed);
      const p: PendingExecution = { schemaVersion: 1, kind, signature, lastValidBlockHeight: prepared.lastValidBlockHeight, pair: kind === "open" ? { ...pair, openingSignature: signature } : pair, sentAt: Date.now() };
      // Saved before sending, so a reload can always find the original signature (EXEC-07).
      if (!usePortfolioStore.getState().setPending(p)) throw new AppError("STORAGE_UNAVAILABLE", "This browser couldn't save the trade before sending, so it wasn't sent.");
      setStep("sending");
      events.emit({ type: "TRANSACTION_SUBMITTED", signature });
      const outcome = await sendAndConfirm(rpc, signed, signature, prepared.lastValidBlockHeight);
      if (!finish(p, outcome)) setNotice({ tone: "info", text: "Solana hasn't confirmed this trade yet. This page keeps checking. Don't trade these markets again until it does." });
    } catch (e) {
      track(e instanceof AppError ? "simulation_failed" : "trade_failed", { kind, code: e instanceof AppError ? e.code : "unknown" });
      setNotice({ tone: "error", text: userMessage(e) });
    } finally { setStep("idle"); setBusyPair(null); }
  }, [finish, setBusyPair, setNotice, setStep]);
}
