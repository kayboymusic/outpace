import type { PairRecord, PairStatus, PendingExecution, Positions, Side } from "../../domain/contracts";
import { abs, minBig } from "../../shared/bigint";

/** Raw comparison of one pair's two legs against the chain. Building block for `reconcilePairs`. */
export type LegState = "paired" | "long-only" | "short-only" | "changed" | "closed";

export function pairState(pair: PairRecord, positions: Positions): LegState {
  const l = positions.get(pair.long.assetId) ?? 0n;
  const s = positions.get(pair.short.assetId) ?? 0n;
  const hasLong = l > 0n, hasShort = s < 0n;
  if (!hasLong && !hasShort) return l === 0n && s === 0n ? "closed" : "changed";
  if (!hasShort) return s === 0n ? "long-only" : "changed";
  if (!hasLong) return l === 0n ? "short-only" : "changed";
  return l === BigInt(pair.long.lots) && -s === BigInt(pair.short.lots) ? "paired" : "changed";
}

export type CloseLeg = { symbol: string; assetId: string; side: Side; lots: bigint; lotDecimals: number };

/**
 * What to close: never more than the pair opened, never more than is there,
 * and nothing on a side that is gone or now points the other way (INV-04).
 */
export function closeLegs(pair: PairRecord, positions: Positions): CloseLeg[] {
  const legs: CloseLeg[] = [];
  const l = positions.get(pair.long.assetId) ?? 0n;
  const s = positions.get(pair.short.assetId) ?? 0n;
  const { long, short } = pair;
  if (l > 0n) legs.push({ symbol: long.symbol, assetId: long.assetId, side: "sell", lots: minBig(BigInt(long.lots), l), lotDecimals: long.lotDecimals });
  if (s < 0n) legs.push({ symbol: short.symbol, assetId: short.assetId, side: "buy", lots: minBig(BigInt(short.lots), -s), lotDecimals: short.lotDecimals });
  return legs;
}

/** Opening refuses markets already held, because Phoenix would merge the new position with the old one (ADR-010). */
export function overlapping(assetIds: string[], positions: Positions): string[] {
  return assetIds.filter((id) => (positions.get(id) ?? 0n) !== 0n);
}

export interface ReconciledPair {
  pair: PairRecord;
  status: PairStatus;
  /** Plain-language explanation for every status except a healthy "open". */
  reason: string | null;
  /** What is actually on-chain for each of the pair's markets, in lots (signed). Null when unverified. */
  actual: { long: bigint | null; short: bigint | null };
  /** Legs Outpace can safely close now. Empty unless the status allows closing. */
  closable: CloseLeg[];
}

const ACTIVE: PairStatus[] = ["open", "unhedged", "imbalanced", "pending_close"];
export const isActive = (s: PairStatus) => ACTIVE.includes(s);

/**
 * Join saved pairs to verified positions (SYS-12, spec §5.5). The chain decides; local records never override it (INV-05).
 * `account` is undefined while unknown (loading or failed), so nothing is assumed to be open or closed.
 */
export function reconcilePairs(pairs: PairRecord[], positions: Positions | undefined, pending: PendingExecution | null): ReconciledPair[] {
  const claimed = new Map<string, string>(); // assetId -> id of the first active pair using it (INV-06)
  return [...pairs].sort((a, b) => a.openedAt - b.openedAt).map((pair): ReconciledPair => {
    const name = (side: "long" | "short") => pair[side].symbol;
    if (pair.closedAt) {
      const byApp = pair.closedBy !== "external";
      return { pair, status: byApp ? "closed" : "externally_closed", reason: byApp ? "Both sides are closed." : "Both sides were closed outside Outpace, or liquidated.", actual: { long: null, short: null }, closable: [] };
    }
    if (!positions) return { pair, status: "unverified", reason: "Positions can't be checked right now.", actual: { long: null, short: null }, closable: [] };
    const actual = { long: positions.get(pair.long.assetId) ?? 0n, short: positions.get(pair.short.assetId) ?? 0n };
    if (pending?.pair.id === pair.id && pending.kind === "close")
      return { pair, status: "pending_close", reason: "Closing. Waiting for Solana to confirm.", actual, closable: [] };

    const legs = pairState(pair, positions);
    if (legs === "closed") {
      const byApp = pair.closingSignatures.length > 0;
      return { pair, status: byApp ? "closed" : "externally_closed", reason: byApp ? "Both sides are closed." : "Both sides were closed outside Outpace, or liquidated.", actual, closable: [] };
    }
    const shared = [pair.long.assetId, pair.short.assetId].filter((id) => claimed.has(id));
    for (const id of [pair.long.assetId, pair.short.assetId]) if (!claimed.has(id)) claimed.set(id, pair.id);
    const closable = closeLegs(pair, positions);
    if (shared.length)
      return { pair, status: "imbalanced", reason: "Another pair uses the same market, so these positions can't be told apart. Review on Phoenix before closing.", actual, closable: [] };
    if (legs === "long-only") return { pair, status: "unhedged", reason: `Only ${name("long")} is still open. ${name("short")} was closed or liquidated, so this is no longer hedged.`, actual, closable };
    if (legs === "short-only") return { pair, status: "unhedged", reason: `Only ${name("short")} is still open. ${name("long")} was closed or liquidated, so this is no longer hedged.`, actual, closable };
    if (legs === "changed") {
      const flipped = actual.long < 0n || actual.short > 0n;
      return {
        pair, status: "imbalanced", actual, closable,
        reason: flipped
          ? "One side now points the other way, so it was changed outside Outpace. Closing only reduces the side that still matches this pair."
          : "These positions were changed outside Outpace. Closing only reduces them by up to what this pair opened.",
      };
    }
    return { pair, status: "open", reason: null, actual, closable };
  });
}

/**
 * Pairs the chain now shows fully flat but that aren't marked closed yet. Marking them stops a later, unrelated
 * position in the same market from being treated as part of the old pair. Recording what was observed; no trade.
 */
export function newlyClosed(reconciled: ReconciledPair[], now: number) {
  return reconciled.filter((r) => !r.pair.closedAt && (r.status === "closed" || r.status === "externally_closed"))
    .map((r) => ({ id: r.pair.id, closedAt: now, closedBy: r.status === "closed" ? ("outpace" as const) : ("external" as const) }));
}

export interface UntrackedPosition { assetId: string; lots: bigint }

/** Phoenix positions not belonging to any active Outpace pair (PORT-09). Never assigned to a pair automatically. */
export function untrackedPositions(reconciled: ReconciledPair[], positions: Positions | undefined): UntrackedPosition[] {
  if (!positions) return [];
  const tracked = new Set(reconciled.filter((r) => isActive(r.status)).flatMap((r) => [r.pair.long.assetId, r.pair.short.assetId]));
  return [...positions].filter(([id, lots]) => lots !== 0n && !tracked.has(id)).map(([assetId, lots]) => ({ assetId, lots }));
}

export interface LegValue { symbol: string; side: "long" | "short"; units: number; entry: number; mark: number | null; valueUsd: number | null; pnlUsd: number | null }
export interface PairValue { legs: LegValue[]; pnlUsd: number | null; grossUsd: number | null; netUsd: number | null }

/**
 * Value a reconciled pair from on-chain quantities (capped at what the pair opened) and live marks.
 * Entry prices come from Phoenix's own position record when it covers exactly this pair, else from the review quote.
 * Missing prices make totals unavailable (null), never zero.
 */
export function valuePair(r: ReconciledPair, marks: Record<string, number | undefined>, phoenixEntries?: Map<string, { lots: bigint; entryPriceUsd: number }>): PairValue {
  const leg = (side: "long" | "short"): LegValue | null => {
    const t = r.pair[side], onChain = side === "long" ? r.actual.long : r.actual.short;
    if (onChain === null) return null;
    const matches = side === "long" ? onChain > 0n : onChain < 0n;
    if (!matches) return null;
    const lots = minBig(abs(onChain), BigInt(t.lots));
    const units = Number(lots) / 10 ** t.lotDecimals;
    const ph = phoenixEntries?.get(t.symbol);
    const entry = ph && abs(ph.lots) === abs(onChain) && ph.entryPriceUsd > 0 ? ph.entryPriceUsd : t.entry;
    const mark = marks[t.symbol] ?? null;
    return {
      symbol: t.symbol, side, units, entry, mark,
      valueUsd: mark === null ? null : units * mark,
      pnlUsd: mark === null ? null : side === "long" ? units * (mark - entry) : units * (entry - mark),
    };
  };
  const legs = [leg("long"), leg("short")].filter((l): l is LegValue => l !== null);
  const all = <K extends "valueUsd" | "pnlUsd">(k: K) => (legs.every((l) => l[k] !== null) ? legs.reduce((s, l) => s + l[k]!, 0) : null);
  const longV = legs.find((l) => l.side === "long")?.valueUsd ?? 0, shortV = legs.find((l) => l.side === "short")?.valueUsd ?? 0;
  const priced = legs.every((l) => l.valueUsd !== null);
  return { legs, pnlUsd: legs.length ? all("pnlUsd") : null, grossUsd: legs.length ? all("valueUsd") : null, netUsd: legs.length && priced ? longV - shortV : null };
}

export interface PortfolioSummary {
  grossExposureUsd: number | null; netExposureUsd: number | null; unrealizedPnlUsd: number | null;
  openPairCount: number; unhedgedPairCount: number; conflictingPairCount: number; untrackedPositionCount: number;
}

/** Totals across active pairs (PORT-03). A position is counted once: shared markets are already flagged as conflicts. */
export function summarize(reconciled: ReconciledPair[], values: Map<string, PairValue>, untracked: UntrackedPosition[]): PortfolioSummary {
  const active = reconciled.filter((r) => isActive(r.status) && r.status !== "pending_close" && r.closable.length > 0);
  const sum = (k: "grossUsd" | "netUsd" | "pnlUsd") => {
    const v = active.map((r) => values.get(r.pair.id)?.[k] ?? null);
    return v.every((x) => x !== null) ? v.reduce((s, x) => s + x!, 0) : null;
  };
  return {
    grossExposureUsd: sum("grossUsd"), netExposureUsd: sum("netUsd"), unrealizedPnlUsd: sum("pnlUsd"),
    openPairCount: reconciled.filter((r) => r.status === "open").length,
    unhedgedPairCount: reconciled.filter((r) => r.status === "unhedged").length,
    conflictingPairCount: reconciled.filter((r) => r.status === "imbalanced").length,
    untrackedPositionCount: untracked.length,
  };
}
