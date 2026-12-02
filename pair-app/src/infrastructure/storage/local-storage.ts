/** The subset of the Web Storage API Outpace uses, so tests can pass an in-memory store. */
export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function browserStore(): KeyValueStore | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } // can throw in private modes
}

export function memoryStore(): KeyValueStore & { dump(): Record<string, string> } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    dump: () => Object.fromEntries(m),
  };
}

/** Raw read. Returns `undefined` when the key is absent, the parsed value otherwise, or throws a SyntaxError on corrupt JSON. */
export function readJson(store: KeyValueStore, key: string): unknown {
  const v = store.getItem(key);
  return v === null ? undefined : JSON.parse(v);
}

/** Returns false if the browser refused to save (quota, private mode). Never throws. */
export function writeJson(store: KeyValueStore, key: string, value: unknown): boolean {
  try { value === null ? store.removeItem(key) : store.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export function canSave(store: KeyValueStore | null): boolean {
  if (!store) return false;
  return writeJson(store, "outpace:v1:probe", 1) && writeJson(store, "outpace:v1:probe", null);
}
