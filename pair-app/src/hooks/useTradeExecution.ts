import { useCallback, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { accounts, preparer, rpc, storage } from "../app/services";
import { canClose, canOpen } from "../config/feature-flags";
import type { OrderIntent, PairRecord, PendingExecution } from "../domain/contracts";
import { AppError, userMessage } from "../domain/errors";
import { events } from "../domain/events";
import { canSave } from "../infrastructure/storage/local-storage";
import { sameMessage } from "../infrastructure/solana/transaction-builder";
import { track } from "../systems/observability";
import { simulateAndVerify } from "../systems/simulation";
import { reviewStatus, type TradeReview } from "../systems/trade-execution";
import { checkOutcome, parseExpected, sendAndConfirm, serializeExpected, signatureOf, verifyOutcome, type Outcome } from "../systems/transaction-lifecycle";
import { signTransaction } from "../systems/wallet-account";
import { wait } from "../shared/time";
import { useExecutionStore } from "../stores/executionStore";
import { usePortfolioStore } from "../stores/portfolioStore";
import { useWalletStore } from "../stores/walletStore";

const isLive = (kind: "open" | "close") => (kind === "open" ? canOpen() : canClose());

/** After confirmation, read the account until it shows the expected positions, or report the difference (EXEC-10). */
async function reconcile(p: PendingExecution): Promise<"verified" | "mismatch" | "unverified"> {
  const expected = parseExpected(p.expectedPositions);
  if (!expected.size) return "unverified";
  for (let i = 0; i < 3; i++) {
    try {
      const acct = await accounts.loadAccount(p.pair.walletAddress);
      if (acct && verifyOutcome(expected, acct.positions).ok) return "verified";
    } catch { /* RPC hiccup: try again */ }
    await wait(2_000);
  }
  return "mismatch";
}

/** Record a definite outcome. Returns false while it is still unknown, so the caller keeps waiting. */
function useFinish() {
  const qc = useQueryClient();
  return useCallback(async (p: PendingExecution, outcome: Outcome): Promise<boolean> => {
    if (outcome.status === "unknown") return false;
    const { setNotice, setStep } = useExecutionStore.getState();
    const name = `${p.pair.long.symbol} / ${p.pair.short.symbol}`;
    if (outcome.status === "confirmed") {
      // Save the pair first: it is on-chain now, whatever the reconciliation finds.
      const { pairs, setPairs } = usePortfolioStore.getState();
      if (p.kind === "open") setPairs([...pairs.filter((x) => x.id !== p.pair.id), p.pair]);
      else setPairs(pairs.map((x) => (x.id === p.pair.id ? { ...x, closingSignatures: [...x.closingSignatures, p.signature] } : x)));
      setStep("verifying");
      const check = await reconcile(p);
      // A verified close that left both markets flat makes the pair history immediately (see PairRecord.closedAt).
      const flat = [...parseExpected(p.expectedPositions).values()].every((v) => v === 0n);
      if (p.kind === "close" && check === "verified" && flat) {
        const st = usePortfolioStore.getState();
        st.setPairs(st.pairs.map((x) => (x.id === p.pair.id ? { ...x, closedAt: Date.now(), closedBy: "outpace" as const } : x)));
      }
      const done = p.kind === "open" ? `Pair opened: bought ${p.pair.long.symbol}, sold ${p.pair.short.symbol}.` : `Closed ${name}.`;
      setNotice(check === "mismatch"
        ? { tone: "warning", text: `Solana confirmed the trade, but your positions don't match what was expected. Check ${name} in Portfolio before trading again.` }
        : { tone: "done", text: done });
      events.emit({ type: p.kind === "open" ? "PAIR_OPENED" : "PAIR_CLOSED", pairId: p.pair.id });
      track(p.kind === "open" ? "pair_opened" : "pair_closed", { reconciled: check });
    } else {
      setNotice({ tone: "error", text: outcome.status === "expired" ? "The trade expired before it reached Solana. Nothing was traded." : `${outcome.message} Nothing was traded.` });
      events.emit({ type: outcome.status === "expired" ? "TRANSACTION_EXPIRED" : "TRANSACTION_FAILED", signature: p.signature });
    }
    usePortfolioStore.getState().setPending(null); // released only after the outcome is recorded
    void qc.invalidateQueries({ queryKey: ["account"] });
    void qc.invalidateQueries({ queryKey: ["traderState"] });
    void qc.invalidateQueries({ queryKey: ["solBalance"] });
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
      if (live && !(await finish(pending, outcome)) && live) t = setTimeout(poll, 5_000);
    };
    t = setTimeout(poll, 1_000);
    return () => { live = false; clearTimeout(t); };
  }, [pending, step, finish]);
}

/** One account-wide lock across tabs, where the browser supports it. A tab that can't get it doesn't trade. */
async function withTradeLock<T>(account: string, fn: () => Promise<T>): Promise<T | "locked"> {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks) return fn();
  return locks.request(`outpace:trade:${account}`, { ifAvailable: true }, async (lock) => (lock ? fn() : "locked")) as Promise<T | "locked">;
}

export function useTradeExecution() {
  const finish = useFinish();
  const { setStep, setBusyPair, setNotice, setReview } = useExecutionStore.getState();

  /** Build and simulate the exact transaction, then show it for review. The wallet is not touched yet. */
  const review = useCallback(async (kind: "open" | "close", pair: PairRecord, orders: OrderIntent[], figures: TradeReview["figures"]) => {
    const { account } = useWalletStore.getState();
    if (!account || usePortfolioStore.getState().pending) return;
    setNotice(null); setReview(null); setStep("checking"); setBusyPair(kind === "close" ? pair.id : null);
    track("trade_preparation_started", { kind });
    try {
      const prepared = await preparer.prepare(account.address, orders);
      track("simulation_succeeded", { kind, unitsConsumed: prepared.unitsConsumed });
      setReview({ kind, pair, orders, prepared, figures });
      setStep("reviewing");
    } catch (e) {
      track("simulation_failed", { kind, code: e instanceof AppError ? e.code : "unknown" });
      setNotice({ tone: "error", text: userMessage(e) });
      setStep("idle"); setBusyPair(null);
    }
  }, [setBusyPair, setNotice, setReview, setStep]);

  const cancel = useCallback(() => { setReview(null); setStep("idle"); setBusyPair(null); }, [setBusyPair, setReview, setStep]);

  /** Sign exactly what was reviewed, save it, send it, and follow it to a verified outcome. */
  const confirm = useCallback(async () => {
    const r = useExecutionStore.getState().review;
    const { wallet, account } = useWalletStore.getState();
    if (!r || !wallet || !account || !isLive(r.kind)) return;
    if (account.address !== r.pair.walletAddress) { cancel(); setNotice({ tone: "error", text: "The wallet account changed. Review the trade again. Nothing was traded." }); return; }
    if (!canSave(storage)) { setNotice({ tone: "error", text: "This browser won't let the app save your pairs, so trading is turned off. Turn off private browsing or allow site storage." }); return; }

    const height = await rpc<number>("getBlockHeight", [{ commitment: "confirmed" }]).catch(() => null);
    const status = reviewStatus(r, Date.now(), height);
    if (!status.ok) { setNotice({ tone: "info", text: "Prices may have moved since this review. Refresh it before signing." }); return; }

    const result = await withTradeLock(r.prepared.traderAddress, async () => {
      usePortfolioStore.getState().reload(); // another tab may have sent a trade since this review was made
      if (usePortfolioStore.getState().pending) throw new AppError("TRANSACTION_UNKNOWN", "Another trade from this account is still waiting for Solana. Wait for it before trading again.");
      setStep("signing");
      track("signature_requested", { kind: r.kind });
      const signed = await signTransaction(wallet, account, r.prepared.transaction);
      const signature = signatureOf(signed);
      if (!sameMessage(signed, r.prepared.transaction)) {
        // Some wallets add their own instructions. Only send the wallet's version if it still does exactly what was reviewed.
        track("wallet_modified_transaction", { kind: r.kind });
        await simulateAndVerify({ rpc, transaction: signed, traderAddress: r.prepared.traderAddress, before: r.prepared.before, orders: r.orders });
      }
      const p: PendingExecution = {
        schemaVersion: 1, kind: r.kind, signature, lastValidBlockHeight: r.prepared.lastValidBlockHeight, sentAt: Date.now(),
        pair: r.kind === "open" ? { ...r.pair, openingSignature: signature } : r.pair,
        expectedPositions: serializeExpected(r.prepared.expectedPositions),
      };
      // Saved before sending, so a reload can always find the original signature (EXEC-07).
      if (!usePortfolioStore.getState().setPending(p)) throw new AppError("STORAGE_UNAVAILABLE", "This browser couldn't save the trade before sending, so it wasn't sent.");
      setReview(null); setStep("sending");
      events.emit({ type: "TRANSACTION_SUBMITTED", signature });
      const outcome = await sendAndConfirm(rpc, signed, signature, r.prepared.lastValidBlockHeight);
      if (!(await finish(p, outcome))) setNotice({ tone: "info", text: "Solana hasn't confirmed this trade yet. This page keeps checking. Don't trade these markets again until it does." });
      return "done" as const;
    }).catch((e: unknown) => {
      track(e instanceof AppError ? "trade_blocked" : "trade_failed", { kind: r.kind, code: e instanceof AppError ? e.code : "unknown" });
      setNotice({ tone: "error", text: userMessage(e) });
      return "failed" as const;
    });
    if (result === "locked") setNotice({ tone: "info", text: "Another Outpace tab is trading from this account. Finish there first." });
    setReview(null); setStep("idle"); setBusyPair(null);
  }, [cancel, finish, setBusyPair, setNotice, setReview, setStep]);

  return { review, confirm, cancel };
}
