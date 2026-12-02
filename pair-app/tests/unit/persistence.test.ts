import { describe, expect, it } from "vitest";
import { memoryStore } from "../../src/infrastructure/storage/local-storage";
import { createRepository, keys, type Scope } from "../../src/systems/persistence";
import { pair } from "./helpers";

const scope: Scope = { network: "mainnet", wallet: "W", account: "A" };
const legacyPair = { id: "p1", wallet: "W", openedAt: 1, signature: "sig1",
  long: { symbol: "NVDA", assetId: "39", lots: "100", entry: 155, lotDecimals: 3 },
  short: { symbol: "AMD", assetId: "45", lots: "40", entry: 457, lotDecimals: 3 } };

describe("scoped keys", () => {
  it("include network, wallet and trading account", () => expect(keys.pairs(scope)).toBe("outpace:v1:mainnet:W:A:pairs"));
});

describe("round trip", () => {
  it("saves and loads pairs and the pending execution", () => {
    const store = memoryStore(), repo = createRepository(store, scope);
    expect(repo.savePairs([pair({ walletAddress: "W", accountAddress: "A" })])).toBe(true);
    const pending = { schemaVersion: 1 as const, kind: "open" as const, signature: "sigX", lastValidBlockHeight: 10, pair: pair(), sentAt: 2 };
    repo.savePending(pending);
    const again = createRepository(store, scope);
    expect(again.loadPairs()).toHaveLength(1);
    expect(again.loadPending()?.signature).toBe("sigX");
    again.savePending(null);
    expect(again.loadPending()).toBeNull();
  });
});

describe("migration from the pre-scaffold format", () => {
  it("moves pairs and the pending trade, keeping IDs and signatures", () => {
    const store = memoryStore();
    store.setItem(keys.legacyPairs("W"), JSON.stringify([legacyPair]));
    store.setItem(keys.legacyPending("W"), JSON.stringify({ kind: "close", signature: "sig2", lastValidBlockHeight: 99, pair: legacyPair, sentAt: 5 }));
    const repo = createRepository(store, scope);
    expect(repo.loadPairs()).toMatchObject([{ id: "p1", openingSignature: "sig1", walletAddress: "W", accountAddress: "A", closingSignatures: [] }]);
    expect(repo.loadPending()).toMatchObject({ kind: "close", signature: "sig2", lastValidBlockHeight: 99 });
    expect(store.getItem(keys.legacyPairs("W"))).toBeNull();
    expect(store.getItem(keys.legacyPending("W"))).toBeNull();
  });
  it("runs once: a second load doesn't duplicate pairs", () => {
    const store = memoryStore();
    store.setItem(keys.legacyPairs("W"), JSON.stringify([legacyPair]));
    createRepository(store, scope);
    expect(createRepository(store, scope).loadPairs()).toHaveLength(1);
  });
});

describe("corrupt storage is recovered safely (UNIT-014)", () => {
  it("keeps a backup of unreadable data before anything can overwrite it", () => {
    const store = memoryStore();
    store.setItem(keys.pairs(scope), "{not json");
    const repo = createRepository(store, scope);
    expect(repo.loadPairs()).toEqual([]);
    const backups = Object.entries(store.dump()).filter(([k]) => k.startsWith(`${keys.pairs(scope)}:corrupt:`));
    expect(backups).toHaveLength(1);
    expect(JSON.parse(backups[0][1])).toBe("{not json");
  });
  it("skips invalid records and keeps the valid ones", () => {
    const store = memoryStore();
    store.setItem(keys.pairs(scope), JSON.stringify([pair({ walletAddress: "W", accountAddress: "A" }), { id: "broken" }, pair({ id: "2", walletAddress: "W", accountAddress: "A", long: { ...pair().long, lots: "-5" } })]));
    expect(createRepository(store, scope).loadPairs().map((p) => p.id)).toEqual(["1"]);
  });
});

describe("wallet isolation (UNIT-015)", () => {
  it("never shows one wallet's pairs to another", () => {
    const store = memoryStore();
    createRepository(store, scope).savePairs([pair({ walletAddress: "W", accountAddress: "A" })]);
    expect(createRepository(store, { ...scope, wallet: "OTHER", account: "B" }).loadPairs()).toEqual([]);
  });
  it("ignores records whose wallet doesn't match the scope even under the right key", () => {
    const store = memoryStore();
    store.setItem(keys.pairs(scope), JSON.stringify([pair({ walletAddress: "SOMEONE", accountAddress: "A" })]));
    expect(createRepository(store, scope).loadPairs()).toEqual([]);
  });
  it("migrates only legacy pairs that belong to this wallet", () => {
    const store = memoryStore();
    store.setItem(keys.legacyPairs("W"), JSON.stringify([{ ...legacyPair, wallet: "SOMEONE" }]));
    expect(createRepository(store, scope).loadPairs()).toEqual([]);
  });
});
