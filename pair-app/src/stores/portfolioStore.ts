import { create } from "zustand";
import type { PairRecord, PendingExecution } from "../domain/contracts";
import type { Repository } from "../systems/persistence/repository";

/** In-memory view of this account's saved pairs. The repository is the durable copy; the chain is the truth. */
export const usePortfolioStore = create<{
  repo: Repository | null; pairs: PairRecord[]; pending: PendingExecution | null;
  attach: (repo: Repository | null) => void;
  /** Re-read from storage, e.g. after another tab changed it. */
  reload: () => void;
  setPairs: (pairs: PairRecord[]) => boolean;
  setPending: (p: PendingExecution | null) => boolean;
}>((set, get) => ({
  repo: null, pairs: [], pending: null,
  attach: (repo) => set({ repo, pairs: repo?.loadPairs() ?? [], pending: repo?.loadPending() ?? null }),
  reload: () => { const repo = get().repo; if (repo) set({ pairs: repo.loadPairs(), pending: repo.loadPending() }); },
  setPairs: (pairs) => { const ok = get().repo?.savePairs(pairs) ?? false; set({ pairs }); return ok; },
  setPending: (pending) => { const ok = get().repo?.savePending(pending) ?? false; set({ pending }); return ok; },
}));
