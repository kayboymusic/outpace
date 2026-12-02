import type { PairRecord, Positions, Side } from "../../domain/contracts";
import { minBig } from "../../shared/bigint";

/**
 * Compare what Outpace opened with what the chain says now. The chain always wins.
 * (The spec's nine PairStatus values replace these five in the portfolio milestone.)
 */
export type PairState = "paired" | "long-only" | "short-only" | "changed" | "closed";

export function pairState(pair: PairRecord, positions: Positions): PairState {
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
 * and nothing on a side that is gone or now points the other way.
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
