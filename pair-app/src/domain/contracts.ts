/**
 * Canonical application contracts (spec §8). These are Outpace's own types, not Phoenix SDK types.
 * Quantities that reach a transaction are integer lots (bigint) or ticks; nullable means unavailable, never zero.
 * Times are UTC Unix milliseconds. Signatures are base58.
 */

export type DecimalString = string;
export type MarketCategory = "crypto" | "equity" | "index" | "commodity" | "forex";
export type TradeAction = "open_pair" | "close_pair" | "recover_leg";
export type PairStatus =
  | "pending_open" | "open" | "imbalanced" | "unhedged" | "pending_close"
  | "closed" | "externally_closed" | "unverified" | "failed";
export type TransactionState =
  | "created" | "preparing" | "simulating" | "awaiting_signature" | "signed" | "submitted" | "confirming"
  | "confirmed" | "finalized" | "reconciling" | "completed" | "reconciliation_required"
  | "rejected" | "failed" | "expired" | "unknown";

/** A Phoenix market as Outpace uses it. `assetId` is the execution identifier; `symbol` is for display and routes. */
export interface MarketDefinition {
  id: string; // canonical: the Phoenix asset ID
  symbol: string;
  displayName: string;
  /** Phoenix's logo for the market (an image on phoenixcdn.trade), or null. */
  logoUri?: string | null;
  category: MarketCategory;
  lotDecimals: number;
  takerFee: number;
  maxLeverage: number | null;
  status: "active" | "halted" | "restricted" | "unknown";
  isolatedOnly: boolean;
  /** Active and usable with the cross-margin account this app trades from. */
  tradable: boolean;
  afterHours: boolean;
  nextSessionChangeAt: string | null;
}

export type Level = [price: number, size: number];
export interface OrderBook { bids: Level[]; asks: Level[] }
export type Side = "buy" | "sell";
/** Signed base-lot position per asset ID, as read from the Phoenix trader account. */
export type Positions = Map<string, bigint>;

export interface CuratedPair {
  id: string; slug: string; longSymbol: string; shortSymbol: string;
  title: string; description: string; theme: string;
  displayOrder: number; featured: boolean; enabled: boolean;
}

export interface PriceObservation { timestamp: number; price: number }
export interface AlignedObservation { timestamp: number; longPrice: number; shortPrice: number }
export interface GapPoint { timestamp: number; longReturnPct: number; shortReturnPct: number; gapPercentagePoints: number }

export interface AccountSnapshot {
  walletAddress: string;
  tradingAccountAddress: string;
  positions: Positions;
  collateralUsd: number;
  fetchedAt: number;
}

/** One order inside an Outpace transaction. Every order requires a full fill within `limitPrice`. */
export interface OrderIntent {
  symbol: string; assetId: string; side: Side; lots: bigint; limitPrice: number; reduceOnly: boolean;
}

export interface ExpectedPositionChange { assetId: string; deltaLots: bigint }

export interface PreparedTrade {
  /** Exactly the bytes the wallet is asked to sign. */
  transaction: Uint8Array;
  lastValidBlockHeight: number;
  unitsConsumed: number;
  /** Compute limit written into the transaction, and the most it can cost in network fees. */
  computeUnits: number;
  maxNetworkFeeLamports: number;
  /** Positions read just before simulation, and the exact positions the trade should leave in its markets. */
  before: Positions;
  expectedPositions: Map<string, bigint>;
  traderAddress: string;
  preparedAt: number;
}

export interface TrackedLeg { symbol: string; assetId: string; lots: string; entry: number; lotDecimals: number }

/** A pair Outpace opened, saved in this browser. The chain, not this record, decides what is actually open. */
export interface PairRecord {
  schemaVersion: 1;
  id: string;
  network: string;
  walletAddress: string;
  accountAddress: string;
  long: TrackedLeg;
  short: TrackedLeg;
  openingSignature: string;
  closingSignatures: string[];
  openedAt: number;
  /**
   * Set once the chain has shown both legs flat. After that the pair is history: later positions in the same
   * markets belong to something else and are never attributed to it (so Outpace can't close them by mistake).
   */
  closedAt?: number;
  closedBy?: "outpace" | "external";
}

/** A signed transaction whose outcome is not known yet. Saved before it is sent, so a reload can resume it. */
export interface PendingExecution {
  schemaVersion: 1;
  kind: "open" | "close";
  signature: string;
  lastValidBlockHeight: number;
  pair: PairRecord;
  sentAt: number;
  /** Positions this trade should leave, per asset ID, checked after confirmation (EXEC-10). Lots as decimal strings. */
  expectedPositions?: [assetId: string, lots: string][];
}

export interface RiskFinding {
  code: string; severity: "info" | "warning" | "blocking"; message: string; assetId?: string;
}

export interface CallRecord {
  id: string; longSymbol: string; shortSymbol: string; createdAt: number;
  baselineLongPrice: number; baselineShortPrice: number;
  type: "unverified_prediction" | "verified_trade"; openingSignature?: string;
}
