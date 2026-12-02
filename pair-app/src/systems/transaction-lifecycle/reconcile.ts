import type { Positions } from "../../domain/contracts";

export type ReconcileResult = { ok: true } | { ok: false; mismatched: { assetId: string; expected: bigint; actual: bigint }[] };

/**
 * After confirmation, check the chain shows the positions the trade should have left (EXEC-10, INV-10).
 * Only the trade's own markets are compared: other markets may change through other apps meanwhile.
 */
export function verifyOutcome(expected: Map<string, bigint>, actual: Positions): ReconcileResult {
  const mismatched = [...expected].filter(([id, lots]) => (actual.get(id) ?? 0n) !== lots).map(([assetId, e]) => ({ assetId, expected: e, actual: actual.get(assetId) ?? 0n }));
  return mismatched.length ? { ok: false, mismatched } : { ok: true };
}

export const serializeExpected = (m: Map<string, bigint>): [string, string][] => [...m].map(([id, v]) => [id, v.toString()]);
export const parseExpected = (e: [string, string][] | undefined) => new Map((e ?? []).map(([id, v]) => [id, BigInt(v)]));
