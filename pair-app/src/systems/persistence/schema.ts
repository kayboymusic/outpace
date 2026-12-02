import { z } from "zod";

const Leg = z.object({
  symbol: z.string().min(1), assetId: z.string().min(1), lots: z.string().regex(/^\d+$/),
  entry: z.number().positive(), lotDecimals: z.number().int().min(-18).max(18),
});

export const PairRecordSchema = z.object({
  schemaVersion: z.literal(1), id: z.string().min(1), network: z.string().min(1),
  walletAddress: z.string().min(1), accountAddress: z.string().min(1),
  long: Leg, short: Leg,
  openingSignature: z.string(), closingSignatures: z.array(z.string()), openedAt: z.number(),
  closedAt: z.number().optional(), closedBy: z.enum(["outpace", "external"]).optional(),
});

export const PendingExecutionSchema = z.object({
  schemaVersion: z.literal(1), kind: z.enum(["open", "close"]), signature: z.string().min(1),
  lastValidBlockHeight: z.number().int().nonnegative(), pair: PairRecordSchema, sentAt: z.number(),
  expectedPositions: z.array(z.tuple([z.string(), z.string().regex(/^-?\d+$/)])).optional(),
});

/** The pre-scaffold browser format (`outpace:v1:pairs:{wallet}` and `outpace:v1:pending:{wallet}`). */
export const LegacyPairSchema = z.object({
  id: z.string().min(1), wallet: z.string().min(1), long: Leg, short: Leg, openedAt: z.number(), signature: z.string(),
});
export const LegacyPendingSchema = z.object({
  kind: z.enum(["open", "close"]), signature: z.string().min(1), lastValidBlockHeight: z.number(),
  pair: LegacyPairSchema, sentAt: z.number(),
});
