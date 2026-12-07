import { create } from "zustand";
import type { PairRecord, Positions } from "../domain/contracts";
import { browserStore, readJson, writeJson } from "../infrastructure/storage/local-storage";

/** Demo pairs, kept apart from real ones under their own key, so they can never mix with real positions. */
const KEY = "outpace:v1:demo:pairs";
const store = browserStore();
const load = (): PairRecord[] => { try { const v = store && readJson(store, KEY); return Array.isArray(v) ? (v as PairRecord[]) : []; } catch { return []; } };

export const useDemoStore = create<{
  pairs: PairRecord[];
  save: (pairs: PairRecord[]) => void;
}>((set) => ({
  pairs: load(),
  save: (pairs) => { if (store) writeJson(store, KEY, pairs); set({ pairs }); },
}));

/** The sample account's positions: the sum of its open demo pairs. */
export function demoPositions(pairs: PairRecord[]): Positions {
  const p: Positions = new Map();
  for (const x of pairs) {
    if (x.closedAt) continue;
    p.set(x.long.assetId, (p.get(x.long.assetId) ?? 0n) + BigInt(x.long.lots));
    p.set(x.short.assetId, (p.get(x.short.assetId) ?? 0n) - BigInt(x.short.lots));
  }
  for (const [k, v] of p) if (v === 0n) p.delete(k);
  return p;
}
