import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { messageBytes, networkFeeLamports, sameMessage } from "../../src/infrastructure/solana/transaction-builder";
import { normalizeTraderState } from "../../src/infrastructure/phoenix/trader-state-adapter";
import { estimateInitialMarginUsd, reviewStatus, type TradeReview } from "../../src/systems/trade-execution";
import { parseExpected, serializeExpected, verifyOutcome } from "../../src/systems/transaction-lifecycle";
import { evaluateClosing, evaluateOpening, isBlocked, maxFeeLamports } from "../../src/systems/risk-management";
import { quoteOpen } from "../../src/systems/trade-quote";
import { RISK_POLICY } from "../../src/config/risk-policy";
import { market } from "./fixtures";
import { pair, pos } from "./helpers";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/trader-state.json", import.meta.url), "utf8")).state;
const traderState = normalizeTraderState(fixture)!;

describe("signed message check (EXEC-06)", () => {
  // wire format: [compact-u16 signature count][64-byte signatures][message]
  const tx = (sig: number, msg: number[]) => new Uint8Array([1, ...new Array(64).fill(sig), ...msg]);
  it("compares only the message, not the signature", () => {
    expect(sameMessage(tx(0, [9, 8, 7]), tx(5, [9, 8, 7]))).toBe(true);
    expect(sameMessage(tx(0, [9, 8, 7]), tx(5, [9, 8, 6]))).toBe(false);
    expect(sameMessage(tx(0, [9, 8, 7]), tx(5, [9, 8, 7, 1]))).toBe(false); // wallet appended an instruction
  });
  it("reads the signature count", () => {
    const two = new Uint8Array([2, ...new Array(128).fill(1), 42]);
    expect([...messageBytes(two)]).toEqual([42]);
    expect(() => messageBytes(new Uint8Array([1, 2, 3]))).toThrow();
  });
  it("prices network fees from the compute limit", () => {
    expect(networkFeeLamports(1_000_000, 20_000n)).toBe(25_000);
    expect(maxFeeLamports()).toBe(5_000 + 28_000);
  });
});

describe("review (RISK-012)", () => {
  const review = (preparedAt: number, lastValidBlockHeight = 1000) => ({ prepared: { preparedAt, lastValidBlockHeight } }) as unknown as TradeReview;
  it("holds prices for the quote lifetime", () => {
    expect(reviewStatus(review(0), 3_000, null)).toEqual({ ok: true, secondsLeft: 7 });
    expect(reviewStatus(review(0), RISK_POLICY.quoteLifetimeMs + 1, null)).toEqual({ ok: false, reason: "quote_expired" });
  });
  it("refuses once the blockhash can no longer land", () => {
    expect(reviewStatus(review(0, 1000), 1_000, 999).ok).toBe(true);
    expect(reviewStatus(review(0, 1000), 1_000, 1000)).toEqual({ ok: false, reason: "blockhash_expired" });
  });
  it("estimates initial margin from leverage, or says it can't", () => {
    expect(estimateInitialMarginUsd([{ usd: 100, maxLeverage: 20 }, { usd: 100, maxLeverage: 10 }])).toBeCloseTo(15);
    expect(estimateInitialMarginUsd([{ usd: 100, maxLeverage: null }])).toBeNull();
  });
});

describe("post-confirmation reconciliation (EXEC-10)", () => {
  const expected = new Map([["39", 100n], ["45", -40n]]);
  it("passes when the chain shows exactly the expected positions in the trade's markets", () => {
    expect(verifyOutcome(expected, pos({ "39": 100n, "45": -40n, "7": 3n })).ok).toBe(true);
  });
  it("reports each mismatch, including a missing leg", () => {
    expect(verifyOutcome(expected, pos({ "39": 100n }))).toEqual({ ok: false, mismatched: [{ assetId: "45", expected: -40n, actual: 0n }] });
  });
  it("survives storage as strings", () => expect(parseExpected(serializeExpected(expected))).toEqual(expected));
});

describe("Phoenix trader state", () => {
  it("reads capabilities, margin and resting-order margin", () => {
    expect(traderState).toMatchObject({ canPlaceMarketOrders: true, canIncreaseRisk: true, canReduceRisk: true, effectiveCollateralUsd: 500, initialMarginUsd: 120, availableCollateralUsd: 380 });
    expect(traderState.markets.get("AMD")?.limitOrderMarginUsd).toBe(12);
    expect(traderState.markets.get("NVDA")?.limitOrderMarginUsd).toBe(0);
    expect(traderState.markets.get("NVDA")?.liquidationPrice).toBeGreaterThan(0);
  });
  it("treats an unreadable response as no information", () => expect(normalizeTraderState({ nope: 1 })).toBeNull());
});

describe("opening checks added in the trading step", () => {
  const account = { walletAddress: "W", tradingAccountAddress: "A", positions: pos({}), collateralUsd: 500, fetchedAt: 0 };
  const now = 1_000_000;
  const feed = { connected: true, lastMessageAt: now, connectedAt: 0 };
  const book = (bid: number, ask: number, size = 1000) => ({ bids: [[bid, size]] as [number, number][], asks: [[ask, size]] as [number, number][], at: now });
  const quote = (over = {}) => {
    const q = quoteOpen({ long: market("NVDA"), short: market("MSFT"), longBook: book(155.9, 156), shortBook: book(420, 420.1), longFundingYear: 5, shortFundingYear: 5, notionalPerLegUsd: 100, slippageBps: 50, feed, now, ...over });
    if (!q.ok) throw new Error(q.message);
    return q;
  };
  const open = (over: Partial<Parameters<typeof evaluateOpening>[0]> = {}) => evaluateOpening({
    account, long: market("NVDA"), short: market("MSFT"), hasPendingExecution: false, mode: "enabled",
    traderState, walletLamports: 1e9, quote: quote(), slippageBps: 50, now, ...over,
  });
  const codes = (f: { code: string }[]) => f.map((x) => x.code);

  it("allows a healthy account", () => expect(isBlocked(open())).toBe(false));
  it("blocks resting limit orders in either market (RISK-008)", () => {
    const f = open({ short: market("AMD") });
    expect(codes(f)).toContain("CONFLICTING_ORDERS");
    expect(isBlocked(f)).toBe(true);
  });
  it("blocks when Phoenix won't let the account increase risk (RISK-019)", () => {
    expect(codes(open({ traderState: { ...traderState, canIncreaseRisk: false } }))).toContain("ACCESS_RESTRICTED");
  });
  it("blocks when the wallet can't pay network fees (RISK-010)", () => {
    const f = open({ walletLamports: maxFeeLamports() - 1 });
    expect(isBlocked(f)).toBe(true);
    expect(f.find((x) => x.code === "INSUFFICIENT_SOL")?.message).toMatch(/0\.000033 SOL/);
  });
  it("warns when estimated margin exceeds available collateral (RISK-009; simulation decides)", () => {
    const f = open({ traderState: { ...traderState, availableCollateralUsd: 1 } });
    expect(codes(f)).toContain("INSUFFICIENT_COLLATERAL");
    expect(isBlocked(f)).toBe(false);
  });
  it("warns about high funding (RISK-017)", () => expect(codes(open({ quote: quote({ longFundingYear: 80, shortFundingYear: 0 }) }))).toContain("FUNDING_COST"));
  it("warns about price impact close to the limit (RISK-018)", () => {
    const thin = { bids: [[155.9, 1000]] as [number, number][], asks: [[156, 0.1], [156.5, 1000]] as [number, number][], at: now };
    expect(codes(open({ quote: quote({ longBook: thin }) }))).toContain("PRICE_IMPACT");
  });
  it("warns when a session change is near (RISK-016)", () => {
    const soon = { ...market("NVDA"), nextSessionChangeAt: new Date(now + 10 * 60_000).toISOString() };
    expect(open({ long: soon }).find((x) => x.code === "SESSION_CHANGE")?.message).toMatch(/10 minutes/);
    const later = { ...market("NVDA"), nextSessionChangeAt: new Date(now + 3 * 3600_000).toISOString() };
    expect(codes(open({ long: later }))).not.toContain("SESSION_CHANGE");
  });
  it("skips Phoenix-state checks while it loads; simulation still guards the trade", () => {
    expect(isBlocked(open({ traderState: undefined, walletLamports: undefined }))).toBe(false);
  });
});

describe("closing checks", () => {
  const close = (over = {}) => evaluateClosing({ hasPendingExecution: false, pricesFresh: true, mode: "enabled", traderState, walletLamports: 1e9, ...over });
  it("allows risk reduction even when opening would be refused", () => {
    expect(isBlocked(close({ traderState: { ...traderState, canIncreaseRisk: false, availableCollateralUsd: 0 } }))).toBe(false);
  });
  it("blocks when Phoenix won't allow risk reduction, or there's no SOL for fees", () => {
    expect(isBlocked(close({ traderState: { ...traderState, canReduceRisk: false } }))).toBe(true);
    expect(isBlocked(close({ walletLamports: 0 }))).toBe(true);
  });
});

describe("pending executions keep their expected outcome", async () => {
  const { memoryStore } = await import("../../src/infrastructure/storage/local-storage");
  const { createRepository } = await import("../../src/systems/persistence");
  it("round-trips expectedPositions", () => {
    const repo = createRepository(memoryStore(), { network: "mainnet", wallet: "W", account: "A" });
    repo.savePending({ schemaVersion: 1, kind: "open", signature: "s", lastValidBlockHeight: 1, pair: pair(), sentAt: 0, expectedPositions: [["39", "100"], ["45", "-40"]] });
    expect(repo.loadPending()?.expectedPositions).toEqual([["39", "100"], ["45", "-40"]]);
  });
});
