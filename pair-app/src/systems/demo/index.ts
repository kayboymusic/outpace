// Demo mode for one matchup (NVDA over AMD), for walkthroughs and the demo video. It runs the whole flow (quote,
// review, sign, portfolio, close) against a sample account, with live Phoenix prices where Phoenix has them. Nothing is
// signed or sent, and every screen it touches says so. All other matchups stay fully real.
import type { AccountSnapshot, Positions } from "../../domain/contracts";
import type { TraderState } from "../../infrastructure/phoenix/trader-state-adapter";
import type { LiveBook, LiveStats, StreamSnapshot } from "../../infrastructure/phoenix/stream-adapter";

export const DEMO = { long: "NVDA", short: "AMD", collateralUsd: 1_000, address: "demo" } as const;
/** Shown beside a "Demo" badge wherever the demo matchup appears. */
export const DEMO_NOTE = "A sample Phoenix account with $1,000. Prices are live from Phoenix; nothing is signed or sent to Solana.";

/** Is this the demo matchup, in either order? (Both orders are demo, so "Swap" keeps working.) */
export const isDemoPair = (a: string, b: string) => {
  const s = new Set([a.toUpperCase(), b.toUpperCase()]);
  return s.size === 2 && s.has(DEMO.long) && s.has(DEMO.short);
};
export const isDemoSymbol = (s: string) => s.toUpperCase() === DEMO.long || s.toUpperCase() === DEMO.short;

/** Used only if Phoenix hasn't sent a price for a demo market at all. */
const FALLBACK_MARK: Record<string, number> = { NVDA: 180, AMD: 160 };

/** A deep, tight book around `mark`, for when Phoenix's own book is empty (stock markets outside US hours). */
function bookAround(mark: number, at: number): LiveBook {
  const levels = (side: 1 | -1) => Array.from({ length: 12 }, (_, i): [number, number] =>
    [+(mark * (1 + side * (0.00015 + i * 0.0002))).toFixed(4), +((20_000 + i * 6_000) / mark).toFixed(4)]);
  return { bids: levels(-1), asks: levels(1), at };
}

/**
 * The live snapshot with the demo markets made usable at any hour: Phoenix's book when it has both sides, otherwise
 * one built around the mark price. Always fresh, so the demo never waits on a quiet market.
 */
export function demoFeed(live: StreamSnapshot, now: number): StreamSnapshot {
  const books = { ...live.books }, stats = { ...live.stats };
  for (const s of [DEMO.long, DEMO.short]) {
    const b = live.books[s], st = live.stats[s];
    const mid = b?.bids[0] && b?.asks[0] ? (b.bids[0][0] + b.asks[0][0]) / 2 : null;
    const mark = st?.mark ?? mid ?? FALLBACK_MARK[s];
    books[s] = b?.bids[0] && b?.asks[0] ? { ...b, at: now } : bookAround(mark, now);
    stats[s] = { mark, fundingYear: st?.fundingYear ?? 0.08, at: now } satisfies LiveStats;
  }
  return { ...live, books, stats, connected: true, connectedAt: Math.min(live.connectedAt || now, now - 1_000), lastMessageAt: now };
}

export function demoAccount(positions: Positions): AccountSnapshot {
  return { walletAddress: DEMO.address, tradingAccountAddress: DEMO.address, positions, collateralUsd: DEMO.collateralUsd, fetchedAt: Date.now() };
}

export function demoTraderState(marginUsedUsd: number): TraderState {
  return {
    canPlaceMarketOrders: true, canIncreaseRisk: true, canReduceRisk: true,
    effectiveCollateralUsd: DEMO.collateralUsd, initialMarginUsd: marginUsedUsd, availableCollateralUsd: Math.max(0, DEMO.collateralUsd - marginUsedUsd),
    riskState: "healthy", riskTier: "demo", markets: new Map(), positions: new Map(),
  };
}

/** Plenty of SOL for fees in the sample wallet. */
export const DEMO_LAMPORTS = 1_000_000_000;

/** A stand-in signature. Never a real one, so it is never linked to an explorer. */
export const demoSignature = () => `demo-${crypto.randomUUID()}`;
export const isDemoSignature = (sig: string) => sig.startsWith("demo-");
