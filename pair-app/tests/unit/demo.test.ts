import { describe, expect, it } from "vitest";
import { demoFeed, demoSignature, isDemoPair, isDemoSignature } from "../../src/systems/demo";
import { demoPositions } from "../../src/stores/demoStore";
import type { PairRecord } from "../../src/domain/contracts";
import type { StreamSnapshot } from "../../src/infrastructure/phoenix/stream-adapter";

const empty: StreamSnapshot = { books: {}, stats: {}, connected: false, lastMessageAt: 0, connectedAt: 0 };

describe("paper trading", () => {
  it("covers NVDA/AMD and BTC/ETH, in either order, and nothing else", () => {
    expect(isDemoPair("NVDA", "AMD")).toBe(true);
    expect(isDemoPair("amd", "nvda")).toBe(true);
    expect(isDemoPair("BTC", "ETH")).toBe(true);
    expect(isDemoPair("ETH", "BTC")).toBe(true);
    expect(isDemoPair("BTC", "SOL")).toBe(false);
    expect(isDemoPair("NVDA", "ETH")).toBe(false);
    expect(isDemoPair("NVDA", "MSFT")).toBe(false);
    expect(isDemoPair("NVDA", "NVDA")).toBe(false);
  });
  it("builds a fresh two-sided book around the mark when Phoenix's book is empty", () => {
    const now = 1_000_000;
    const f = demoFeed({ ...empty, stats: { NVDA: { mark: 130, fundingYear: 0.1, at: 0 } }, books: { NVDA: { bids: [[129, 1]], asks: [], at: 0 } } }, now, ["NVDA", "AMD"]);
    const b = f.books.NVDA;
    expect(b.bids[0][0]).toBeLessThan(130);
    expect(b.asks[0][0]).toBeGreaterThan(130);
    expect(b.at).toBe(now);
    expect(f.books.AMD.asks.length).toBeGreaterThan(0); // no data at all: a fallback price, never an empty book
    expect(f.connected && f.lastMessageAt === now && f.connectedAt < now).toBe(true);
  });
  it("keeps Phoenix's own book when it has both sides", () => {
    const f = demoFeed({ ...empty, books: { NVDA: { bids: [[129.9, 3]], asks: [[130.1, 2]], at: 5 } } }, 10, ["NVDA"]);
    expect(f.books.NVDA.asks[0]).toEqual([130.1, 2]);
  });
  it("adds up open demo pairs into positions, ignoring closed ones", () => {
    const pair = (id: string, closedAt?: number): PairRecord => ({ schemaVersion: 1, id, network: "mainnet", walletAddress: "demo", accountAddress: "demo",
      long: { symbol: "NVDA", assetId: "39", lots: "761", entry: 131, lotDecimals: 3 }, short: { symbol: "AMD", assetId: "40", lots: "235", entry: 425, lotDecimals: 3 },
      openingSignature: "paper-x", closingSignatures: [], openedAt: 1, closedAt });
    expect(demoPositions([pair("a"), pair("b", 5)])).toEqual(new Map([["39", 761n], ["40", -235n]]));
    expect(demoPositions([pair("b", 5)]).size).toBe(0);
  });
  it("uses stand-in signatures that can't be mistaken for real ones", () => {
    expect(isDemoSignature(demoSignature())).toBe(true);
    expect(isDemoSignature("5h3Kq")).toBe(false);
  });
});
