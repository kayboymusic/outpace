import type { PairRecord } from "../../domain/contracts";
import { lotsToUnits } from "../trade-quote/sizing";

/** Estimated gross P&L from entry prices and current marks, before fees and funding (spec §9.3). */
export function pairPnlUsd(pair: PairRecord, longMark: number | undefined, shortMark: number | undefined): number | null {
  if (!longMark || !shortMark) return null;
  const qL = lotsToUnits(BigInt(pair.long.lots), pair.long.lotDecimals);
  const qS = lotsToUnits(BigInt(pair.short.lots), pair.short.lotDecimals);
  return (longMark - pair.long.entry) * qL + (pair.short.entry - shortMark) * qS;
}
