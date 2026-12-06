import type { PairRecord, PendingExecution } from "../../domain/contracts";
import { readJson, writeJson, type KeyValueStore } from "../../infrastructure/storage/local-storage";
import { LegacyPairSchema, LegacyPendingSchema, PairRecordSchema, PendingExecutionSchema } from "./schema";

/** Every record is scoped to network + wallet + trading account, so switching wallets never shows another's pairs. */
export interface Scope { network: string; wallet: string; account: string }

export const keys = {
  pairs: (s: Scope) => `outpace:v1:${s.network}:${s.wallet}:${s.account}:pairs`,
  transactions: (s: Scope) => `outpace:v1:${s.network}:${s.wallet}:${s.account}:transactions`,
  legacyPairs: (wallet: string) => `outpace:v1:pairs:${wallet}`,
  legacyPending: (wallet: string) => `outpace:v1:pending:${wallet}`,
  preferences: "outpace:v1:preferences",
  /** Name of the wallet last connected, for reconnecting after a reload. Never an address. */
  lastWallet: "outpace:v1:last-wallet",
};

type Validator<T> = { safeParse(v: unknown): { success: true; data: T } | { success: false } };

/** Read a list, keeping valid items. A corrupt value is copied to a backup key before anything can overwrite it. */
function readList<T>(store: KeyValueStore, key: string, schema: Validator<T>): { items: T[]; skipped: number } {
  let raw: unknown;
  try { raw = readJson(store, key); }
  catch {
    const backup = `${key}:corrupt:${Date.now()}`;
    writeJson(store, backup, store.getItem(key));
    console.warn("[outpace] saved data was unreadable; a copy was kept under", backup);
    return { items: [], skipped: 1 };
  }
  if (raw === undefined) return { items: [], skipped: 0 };
  const list = Array.isArray(raw) ? raw : [raw];
  const items: T[] = [];
  for (const v of list) { const p = schema.safeParse(v); if (p.success) items.push(p.data); }
  if (items.length < list.length) console.warn(`[outpace] skipped ${list.length - items.length} unreadable saved record(s)`);
  return { items, skipped: list.length - items.length };
}

/** One-time move from the pre-scaffold keys. Old keys are removed only after the new ones are written. */
export function migrateLegacy(store: KeyValueStore, s: Scope): void {
  const toRecord = (p: ReturnType<typeof LegacyPairSchema.parse>): PairRecord => ({
    schemaVersion: 1, id: p.id, network: s.network, walletAddress: s.wallet, accountAddress: s.account,
    long: p.long, short: p.short, openingSignature: p.signature, closingSignatures: [], openedAt: p.openedAt,
  });
  const oldPairs = readList(store, keys.legacyPairs(s.wallet), LegacyPairSchema);
  if (oldPairs.items.length || oldPairs.skipped) {
    const current = readList(store, keys.pairs(s), PairRecordSchema).items;
    const ids = new Set(current.map((p) => p.id));
    const merged = [...current, ...oldPairs.items.filter((p) => p.wallet === s.wallet && !ids.has(p.id)).map(toRecord)];
    if (writeJson(store, keys.pairs(s), merged) && !oldPairs.skipped) store.removeItem(keys.legacyPairs(s.wallet));
  }
  let oldPending: unknown;
  try { oldPending = readJson(store, keys.legacyPending(s.wallet)); } catch { oldPending = undefined; }
  const pending = LegacyPendingSchema.safeParse(oldPending);
  if (pending.success) {
    const p = pending.data;
    const next: PendingExecution = { schemaVersion: 1, kind: p.kind, signature: p.signature, lastValidBlockHeight: p.lastValidBlockHeight, pair: toRecord(p.pair), sentAt: p.sentAt };
    if (writeJson(store, keys.transactions(s), [next])) store.removeItem(keys.legacyPending(s.wallet));
  }
}

export function createRepository(store: KeyValueStore, scope: Scope) {
  migrateLegacy(store, scope);
  return {
    scope,
    loadPairs: (): PairRecord[] => readList(store, keys.pairs(scope), PairRecordSchema).items
      .filter((p) => p.walletAddress === scope.wallet && p.accountAddress === scope.account),
    savePairs: (pairs: PairRecord[]) => writeJson(store, keys.pairs(scope), pairs),
    /** The one unresolved execution for this account, if any (policy: one at a time). */
    loadPending: (): PendingExecution | null => readList(store, keys.transactions(scope), PendingExecutionSchema).items[0] ?? null,
    savePending: (p: PendingExecution | null) => writeJson(store, keys.transactions(scope), p ? [p] : []),
  };
}
export type Repository = ReturnType<typeof createRepository>;
