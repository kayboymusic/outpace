import { create } from "zustand";

export type ExecutionStep = "idle" | "checking" | "signing" | "sending";
export type Notice = { tone: "error" | "done" | "info"; text: string } | null;

/** Progress of the one financial action that may run at a time. */
export const useExecutionStore = create<{
  step: ExecutionStep; busyPairId: string | null; notice: Notice;
  setStep: (s: ExecutionStep) => void; setBusyPair: (id: string | null) => void; setNotice: (n: Notice) => void;
}>((set) => ({
  step: "idle", busyPairId: null, notice: null,
  setStep: (step) => set({ step }), setBusyPair: (busyPairId) => set({ busyPairId }), setNotice: (notice) => set({ notice }),
}));
