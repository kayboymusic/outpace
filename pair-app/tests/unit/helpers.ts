import type { PairRecord } from "../../src/domain/contracts";

export const pos = (o: Record<string, bigint>) => new Map(Object.entries(o));

export const pair = (over: Partial<PairRecord> = {}): PairRecord => ({
  schemaVersion: 1, id: "1", network: "mainnet", walletAddress: "W", accountAddress: "A",
  long: { symbol: "NVDA", assetId: "39", lots: "100", entry: 155, lotDecimals: 3 },
  short: { symbol: "AMD", assetId: "45", lots: "40", entry: 457, lotDecimals: 3 },
  openingSignature: "s", closingSignatures: [], openedAt: 0, ...over,
});
