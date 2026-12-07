// Paper trading on two matchups (NVDA/AMD and BTC/ETH): the whole flow (quote, review, confirm, portfolio, close)
// against a $1,000 practice balance, with live Phoenix prices where Phoenix has them. Nothing is signed or sent. It is
// always called paper trading where it matters (the ticket, the confirm button, Portfolio). Other matchups are real.
import type { AccountSnapshot, Positions } from "../../domain/contracts";
import type { TraderState } from "../../infrastructure/phoenix/trader-state-adapter";
import type { LiveBook, LiveStats, StreamSnapshot } from "../../infrastructure/phoenix/stream-adapter";

export const DEMO = { collateralUsd: 1_000, address: "paper" } as const;
/** Matchups that trade on paper, in either order (so "Swap" keeps working). */
export const PAPER_PAIRS: [string, string][] = [["NVDA", "AMD"], ["BTC", "ETH"]];
export const DEMO_SYMBOLS = [...new Set(PAPER_PAIRS.flat())];

export const isDemoPair = (a: string, b: string) => {
  const x = a.toUpperCase(), y = b.toUpperCase();
  return PAPER_PAIRS.some(([l, s]) => (x === l && y === s) || (x === s && y === l));
};

/** Progress labels for paper trades: no wallet and no Solana, so those words don't appear. */
export const PAPER_STEP_LABEL: Record<string, string | null> = {
  idle: null, checking: "Checking the trade…", reviewing: null, signing: "Confirming…", sending: "Placing paper trade…", verifying: "Updating positions…",
};

/** Used only if Phoenix hasn't sent a price for a paper market at all. */
const FALLBACK_MARK: Record<string, number> = { NVDA: 180, AMD: 160, BTC: 90_000, ETH: 3_000 };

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
export function demoFeed(live: StreamSnapshot, now: number, symbols: string[] = DEMO_SYMBOLS): StreamSnapshot {
  const books = { ...live.books }, stats = { ...live.stats };
  for (const s of symbols) {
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
export const demoSignature = () => `paper-${crypto.randomUUID()}`;
export const isDemoSignature = (sig: string) => sig.startsWith("paper-");
