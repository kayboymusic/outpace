import type { Pair } from "./rules";

// Pairs live in this browser only. Phoenix doesn't know which positions belong together.
export type Pending = { kind: "open" | "close"; signature: string; lastValidBlockHeight: number; pair: Pair; sentAt: number };
const key = (kind: string, wallet: string) => `outpace:v1:${kind}:${wallet}`;

function read<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
/** Returns false if the browser refused to save. */
function write(k: string, value: unknown): boolean {
  try { value === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(value)); return true; } catch { return false; }
}
export const canSave = () => write("outpace:v1:probe", 1) && write("outpace:v1:probe", null);
export const loadPairs = (wallet: string) => read<Pair[]>(key("pairs", wallet), []);
export const savePairs = (wallet: string, pairs: Pair[]) => write(key("pairs", wallet), pairs);
export const loadPending = (wallet: string) => read<Pending | null>(key("pending", wallet), null);
export const savePending = (wallet: string, p: Pending | null) => write(key("pending", wallet), p);
