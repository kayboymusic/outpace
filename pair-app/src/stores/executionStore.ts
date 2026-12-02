import { create } from "zustand";
import type { TradeReview } from "../systems/trade-execution";

export type ExecutionStep = "idle" | "checking" | "reviewing" | "signing" | "sending" | "verifying";
export type Notice = { tone: "error" | "done" | "info" | "warning"; text: string } | null;

/** Progress of the one financial action that may run at a time, and the review awaiting approval. */
export const useExecutionStore = create<{
  step: ExecutionStep; busyPairId: string | null; notice: Notice; review: TradeReview | null;
  setStep: (s: ExecutionStep) => void; setBusyPair: (id: string | null) => void; setNotice: (n: Notice) => void;
  setReview: (r: TradeReview | null) => void;
}>((set) => ({
  step: "idle", busyPairId: null, notice: null, review: null,
  setStep: (step) => set({ step }), setBusyPair: (busyPairId) => set({ busyPairId }), setNotice: (notice) => set({ notice }),
  setReview: (review) => set({ review }),
}));

export const STEP_LABEL: Record<ExecutionStep, string | null> = {
  idle: null, checking: "Checking the trade…", reviewing: null, signing: "Approve in your wallet",
  sending: "Sending to Solana…", verifying: "Checking your positions…",
};
