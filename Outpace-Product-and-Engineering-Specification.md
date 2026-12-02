# OUTPACE — Product and Engineering Specification

**Version:** 2.0 consolidated · **Date:** 2 December 2026  
**Release:** Hackathon MVP · **Network:** Solana · **Venue:** Phoenix  
**Submission deadline:** 8 December 2026, 21:00 UTC (as reported in the source overview)  
**Status:** Working prototype; unsigned simulations reported successful; signed live execution not yet verified.

> Back one market against another.

This document consolidates the initial PRD, expanded product and technical specification, and detailed architecture into a single engineering reference. It preserves the existing prototype rather than prescribing a rewrite. Requirements, interfaces, configuration values and architectural choices introduced in the preceding specifications are proposed targets unless explicitly identified as existing capabilities.

## Contents

1. [Product requirements](#part-i--product-requirements)
2. [Technical specification](#part-ii--technical-specification)
3. [System architecture](#part-iii--system-architecture)
4. [Security, resilience and quality](#part-iv--security-resilience-and-quality)
5. [Delivery and future development](#part-v--delivery-and-future-development)

# PART I — PRODUCT REQUIREMENTS

## 1. Product definition

Outpace is a non-custodial pair-trading web application that converts a relative market view such as “I think NVDA will beat AMD” into a long perpetual position in NVDA and a short perpetual position in AMD. Both instructions are placed in one wallet-authorized Solana transaction. Both must fully execute within approved price limits, or the trading changes must revert. This stronger guarantee requires verified Phoenix order semantics that reject incomplete fills; simulation alone does not establish it.

### 1.1 Problem and solution

| Problem | Solution |
|---|---|
| Two independent orders create execution mismatch risk | Atomic two-leg execution with required full fills |
| Trading two markets requires multiple actions | Sentence-based selection and one review/signing workflow |
| Exchange positions are displayed separately | Logical pair portfolio and combined P&L |
| Relative performance is difficult to interpret | Normalized performance-gap chart |
| Funding, margin and execution costs are difficult to understand | Plain-language estimates and bounded prices |
| Finding relevant comparisons is difficult | Curated thematic matchups |
| A leg may be liquidated or externally changed | Reconciliation, exposure warnings and recovery actions |

### 1.2 Users

- Primary: crypto-native Solana wallet users, relative-value traders, and traders comparing equities, commodities and crypto.
- Secondary: less experienced derivatives traders and market commentators.
- Evaluation audience: hackathon judges assessing utility, design, execution and Solana integration.

### 1.3 Goals and principles

- One strategy, two positions; both sides or neither at execution.
- Non-custodial: never hold user signing keys or funds.
- Opinion-first interaction, not a dense trading terminal.
- Transparent prices, fees, funding, exposure and risks.
- Public market browsing without wallet connection.
- Distinguish atomic execution from ongoing hedging: liquidation, changing exposure and external trades remain possible.

### 1.4 Existing prototype status (reported, not independently inspected)

| Capability | Status |
|---|---|
| Atomic opening and closing; remaining-leg recovery | Simulation-tested against live Phoenix program |
| Exact pre-signature simulation checks | Built and tested by simulation |
| Live prices, gap chart, fees and funding | Working |
| Desktop/mobile and light/dark modes | Checked |
| Signed real-wallet trade | Outstanding |
| Discovery, multi-page portfolio and sharing | Not built in source overview |

## 2. Scope and priorities

P0 = release-critical; P1 = important but not a release blocker; P2 = optional; Future = post-hackathon.

| Capability | Priority |
|---|---|
| Atomic open/close, simulation, transaction tracking, live prices | P0 |
| Sentence-based trade builder, quote/review, safety controls | P0 |
| Matchups discovery (8–12 curated pairs), custom pairs | P0 |
| Matchup detail, shareable ordered route, portfolio and recovery | P0 |
| Real-wallet validation, responsive supported wallet experience | P0 |
| Historical trade history, correlation, volatility, search, education | P1 |
| Call cards, verified-trade sharing, earnings calendar, exports | P2 |
| Cross-device records, weighted/beta-adjusted pairs, automated gap TP/SL | Future |
| Baskets, autonomous trading, additional venues, AI recommendations, monetization/token | Out of MVP |

## 3. User stories

| ID | Story |
|---|---|
| US-01 | Discover relevant comparisons without searching all combinations. |
| US-02 | Select a market expected to outperform another. |
| US-03 | Understand relative historical performance. |
| US-04 | Review exposure, fees, funding and execution constraints. |
| US-05 | Open both positions together with one authorization. |
| US-06 | Monitor both positions as one strategy. |
| US-07 | Close both positions together. |
| US-08 | Identify a missing or changed leg and recover safely. |
| US-09 | Share a prediction without exposing wallet identity. |
| US-10 | Understand failed or unresolved transactions and whether exposure changed. |

## 4. Information architecture

```mermaid
flowchart TD
    A[Outpace shell] --> B[Matchups]
    A --> C[Portfolio]
    A --> D[How it works]
    B --> E[Custom pair builder]
    B --> F[Matchup detail]
    E --> F
    F --> G[Trade review and execution]
    C --> H[Close or recover]
    C --> I[History]
    F --> J[Call card]
```

| Route | Access | Priority |
|---|---|---|
| `/` | Public discovery | P0 |
| `/trade` | Public custom pair | P0 |
| `/trade/[long]/[short]` | Public analysis; wallet to execute | P0 |
| `/portfolio` | Wallet-scoped | P0 |
| `/portfolio?tab=history` | Wallet-scoped | P1 |
| `/how-it-works` | Public | P1 |

Proposed routes supersede the illustrative `/NVDA-vs-AMD` pattern; preserve existing links if present. Global navigation contains wordmark, Matchups, Portfolio, How it works, wallet control and theme control. Mobile navigation exposes core actions without excessive interaction.

## 5. Functional requirements

### 5.1 Discovery (P0)

| ID | Requirement |
|---|---|
| DISC-01 | Load 8–12 curated pairs from configuration, not exhaustive pair ranking. |
| DISC-02 | Group by theme; resolve canonical market IDs and eligibility. |
| DISC-03 | Show both symbols, theme, 24-hour gap and miniature normalized chart. |
| DISC-04 | Navigate to ordered matchup detail; allow custom compatible pairs. |
| DISC-05 | Handle loading, stale, unavailable and nontradable markets explicitly. |
| DISC-06 | Category filtering; search by name/symbol (P1); preserve filters where practical. |

Proposed curated list (symbols and availability require validation): NVDA/AMD, AAPL/MSFT, GOOGL/META, TSLA/NVDA, SOL/ETH, BTC/ETH, GOLD/OIL, SPY/BTC, GOLD/BTC, NVDA/BTC. Editorial order is not an investment recommendation.

**Acceptance:** All cards resolve correctly; no wallet needed; user reaches trading interface within two interactions; no exhaustive market-pair fetches.

### 5.2 Matchup detail (P0)

| ID | Requirement |
|---|---|
| MATCH-01 | Headline: “I think [Market A] will beat [Market B].” |
| MATCH-02 | Both market names are searchable selectors; blue long, orange short. |
| MATCH-03 | Reject identical or incompatible markets; allow reverse pair. |
| MATCH-04 | Update ordered URL and invalidate quote on market change. |
| MATCH-05 | Display normalized lines and gap shading; ranges 1H, 24H, 7D, 30D subject to availability; default 7D. |
| MATCH-06 | Show current prices, liquidity, funding, estimated fees, price impact and market hours where supported. |
| MATCH-07 | Correlation and relative-return volatility (P1); verified earnings dates (P2). |
| MATCH-08 | Enter position size and review transaction before signature. |

Desktop: headline above two columns (chart/stats and trading panel). Mobile: headline, selectors, chart, trading panel, stats and risk. Chart tooltip shows timestamp, returns and gap. Missing observations remain visible as gaps or unavailable data.

**Acceptance:** User can select two distinct eligible markets, understand comparative performance, configure exposure, inspect costs and initiate a valid trade.

### 5.3 Trade configuration and review (P0)

- Default sizing: equal USD-equivalent opening notional per leg. $50 per side means $100 gross exposure, not necessarily $100 collateral.
- Immediate full-fill orders with explicit price bounds; no custom leverage control in MVP. Margin follows verified Phoenix rules.
- Review displays market directions, quantities, expected prices, worst approved prices, gross exposure, available/required collateral, trading fees, estimated daily funding and network fees.
- Validate markets, wallet/network/account, collateral, SOL balance, lot minimums, fresh executable liquidity, size cap, conflicts, price limits and simulation.
- User must explicitly authorize each financial action; material changes require a new review/validation.

### 5.4 Execution (P0)

| ID | Requirement |
|---|---|
| EXEC-01 | Support Phantom and Solflare; verify compatible account and authority. |
| EXEC-02 | Reject opening with conflicting positions or orders in either market. |
| EXEC-03 | Construct both orders in one transaction; require full fills and bounded prices. |
| EXEC-04 | Simulate final message and compare resulting positions before signing. |
| EXEC-05 | Reject unexpected state, program errors or unintended resting orders. |
| EXEC-06 | Sign only after validation; verify signed message matches validated message. |
| EXEC-07 | Persist signature and intent before broadcasting where supported. |
| EXEC-08 | Track confirmation, definitive failure, expiry and unknown outcomes. |
| EXEC-09 | Prevent duplicate submissions and restore unresolved executions after reload. |
| EXEC-10 | Reconcile resulting account state before marking completed. |
| EXEC-11 | Close both legs atomically or offer explicit remaining-leg recovery. |

**Acceptance:** A valid opening creates exactly the two requested positions; failure of either required instruction reverts trading changes; failed simulation never opens signing; no blind retry or duplicate execution.

### 5.5 Portfolio (P0)

| ID | Requirement |
|---|---|
| PORT-01 | Display wallet/account-scoped tracked pairs. |
| PORT-02 | Show direction, quantities, entry/current prices and available P&L/funding. |
| PORT-03 | Aggregate gross/net exposure and combined P&L without double counting. |
| PORT-04 | Display a miniature gap chart per open pair. |
| PORT-05 | Detect missing, changed or unverified positions. |
| PORT-06 | Close both or close what's left when safe. |
| PORT-07 | Display pending, failed, confirmed and reconciliation states. |
| PORT-08 | Closed history where records are available (P1). |
| PORT-09 | Persist pair relationships locally; display untracked positions separately. |

| Pair state | Meaning/action |
|---|---|
| Pending open/close | Monitor; no conflicting execution |
| Open | Both expected legs present; close both |
| Imbalanced/conflict | Unexpected direction/quantity; review before acting |
| Unhedged | Only one expected leg remains; recover if verified |
| Externally closed | Both disappeared; inspect history |
| Closed | Verified closing outcome |
| Unverified | Account state unavailable; refresh |
| Failed | Opening failed; inspect error |

**Acceptance:** Portfolio reflects verified account state, not merely local records. Users can identify, monitor and close tracked pairs. Local storage loss must not imply exchange exposure disappeared.

### 5.6 Closing and recovery (P0)

Read actual current quantities; reverse directions with verified reduce-only protection; enforce price bounds/full fills and simulate. Reject reversal or ambiguous external exposure. Close both atomically if both verified legs remain; otherwise offer single-leg recovery. Record signatures and available realized P&L. Opening caps must not block legitimate risk-reducing closure.

### 5.7 Education (P1)

One concise screen explaining long/short, relative performance, atomic execution versus ongoing risk, funding, fees, slippage, liquidation, wallet custody and non-advice disclosure.

### 5.8 Call cards (P2)

Export a branded image with ordered markets, call date, baseline, normalized gap chart and current gap. Distinguish unverified predictions from verified trades. Hide wallet address by default; allow explicit disclosure only by choice. Render locally where practical. No social network, leaderboard or on-chain registry for MVP.

## 6. Design system

The headline is the form; the shaded gap is the recurring visual across cards, charts, portfolio and sharing. Blue identifies the long market, orange the short market; these colors do not mean price up/down. Gap shading changes at the crossing point. P&L uses signs and text, never color alone.

| Token | Proposed value |
|---|---|
| Typeface | Schibsted Grotesk |
| Long / short | `#2563EB` / `#C65D13` |
| Light / dark canvas | `#F4F6F9` / `#0B1220` |
| Light / dark surface | `#FFFFFF` / `#151E2D` |
| Light / dark text | `#172033` / `#F1F5F9` |
| Display / H1 / H2 / H3 | 48–56 / 32 / 24 / 18 px |
| Body / caption | 14–16 / 12 px |
| Base spacing | 4 px |
| Card padding | 16–24 px |
| Input/card/modal radius | 8/12/16 px |
| Mobile margin / desktop max width | 16 px / 1440 px |
| Primary touch targets | 44 × 44 px |

Use tabular numerals for financial values, minimal motion, clear focus and accessible chart equivalents. Validate contrast in both modes. Breakpoints: 320–767 mobile, 768–1023 tablet, 1024–1439 desktop, 1440+ expanded desktop.

| Avoid | Use |
|---|---|
| Delta mismatch | Your positions no longer match |
| Funding -0.004% | Estimated daily funding cost: $0.02 |
| FOK rejected | Both sides could not fill at your price limits |
| Atomic rollback | Neither position was opened |
| Slippage 0.5% | Buy for no more than $157.07 |
| RPC timeout | We are still checking your transaction |

All screens need loading, empty, unavailable, stale, wallet-disconnected, unsupported, error and relevant transaction states. Do not use fabricated zero values.

# PART II — TECHNICAL SPECIFICATION

## 7. Architecture and stack decisions

Use a modular monolith, a client-orchestrated trading workflow, server-side RPC proxy, shared market-data subscriptions and browser-local persistence. No separate trading backend, database, custom Solana program or autonomous execution for MVP.

| Layer | Proposed technology (existing tested stack takes precedence) |
|---|---|
| App | Existing framework; Next.js/React if compatible |
| Language | TypeScript |
| Styling/UI | Existing system or Tailwind/Radix |
| Remote state | TanStack Query or equivalent |
| Client state | Zustand or React Context |
| Charts | Custom SVG or suitable chart library (e.g., Lightweight Charts) |
| Precision/validation | Decimal.js and Zod or equivalents |
| Chain/exchange/wallet | Existing tested Solana/Phoenix SDK and compatible wallet adapter |
| Persistence | Existing localStorage or IndexedDB |
| Testing | Existing runner or Vitest; Playwright |
| Deployment | Existing host or Vercel |

No migration just to conform to this proposal. Exact installed versions, Phoenix program ID, URLs, account layouts and order instruction semantics require repository verification.

## 8. Canonical domain contracts

The following are application-defined TypeScript contracts, not official SDK definitions. Decimal strings and integer ticks/lots prevent floating-point execution errors. Nullable data is unavailable, not zero. Times are UTC Unix milliseconds, fees integer lamports, slippage integer basis points, signatures base58.

```typescript
type DecimalString = string;
type MarketCategory = 'crypto' | 'equity' | 'index' | 'commodity' | 'forex';
type TradeAction = 'open_pair' | 'close_pair' | 'recover_leg';
type PairStatus = 'pending_open' | 'open' | 'imbalanced' | 'unhedged' | 'pending_close' | 'closed' | 'externally_closed' | 'unverified' | 'failed';
type TransactionState = 'created' | 'preparing' | 'simulating' | 'awaiting_signature' | 'signed' | 'submitted' | 'confirming' | 'confirmed' | 'finalized' | 'reconciling' | 'completed' | 'reconciliation_required' | 'rejected' | 'failed' | 'expired' | 'unknown';

interface MarketDefinition {
  id: string; symbol: string; displayName: string; category: MarketCategory;
  exchangeMarketId: string; marketAddress: string; quoteAsset: string;
  baseLotSize: DecimalString; priceTickSize: DecimalString;
  minimumQuantity: DecimalString; contractMultiplier: DecimalString;
  status: 'active' | 'halted' | 'restricted' | 'unknown'; updatedAt: number;
}
interface MarketSnapshot {
  marketId: string; markPrice: DecimalString | null; indexPrice: DecimalString | null;
  bestBid: DecimalString | null; bestAsk: DecimalString | null;
  fundingRate: DecimalString | null; fundingIntervalSeconds: number | null;
  volume24h: DecimalString | null; priceChange24h: DecimalString | null;
  timestamp: number; isStale: boolean;
}
interface Candle {
  marketId: string; timestamp: number;
  open: DecimalString; high: DecimalString; low: DecimalString; close: DecimalString;
  volume: DecimalString | null;
}
interface DataEnvelope<T> {
  data: T; source: string; receivedAt: number; sourceTimestamp: number | null;
  sequence?: number; slot?: number; freshness: 'fresh' | 'stale' | 'unavailable';
}
interface OrderBookLevel { price: DecimalString; quantity: DecimalString; }
interface OrderBookSnapshot {
  marketId: string; bids: OrderBookLevel[]; asks: OrderBookLevel[];
  timestamp: number; sequence?: number;
}
interface AccountSnapshot {
  walletAddress: string; tradingAccountAddress: string; network: string;
  authorityVerified: boolean; collateralUsd: DecimalString | null;
  availableCollateralUsd: DecimalString | null; solBalanceLamports: string;
  positions: ExchangePosition[]; openOrders: ExchangeOrder[];
  slot: number; fetchedAt: number;
}
interface CuratedPair {
  id: string; slug: string; longMarketId: string; shortMarketId: string;
  title: string; description: string; category: string;
  displayOrder: number; featured: boolean; enabled: boolean;
}
interface PriceObservation { timestamp: number; price: DecimalString; }
interface AlignedObservation { timestamp: number; longPrice: DecimalString; shortPrice: DecimalString; }
interface GapPoint {
  timestamp: number; longReturnPct: DecimalString; shortReturnPct: DecimalString;
  gapPercentagePoints: DecimalString;
}
interface PairAnalyticsResult {
  observations: GapPoint[]; currentGap: DecimalString | null;
  correlation: number | null; spreadVolatility: number | null;
  observationCount: number; periodStart: number; periodEnd: number;
  dataQuality: 'complete' | 'partial' | 'insufficient';
}
interface MatchupView {
  matchup: CuratedPair; longMarket: MarketDefinition; shortMarket: MarketDefinition;
  gap24h: DecimalString | null; chart: GapPoint[]; isTradable: boolean;
  dataStatus: 'fresh' | 'stale' | 'unavailable';
}
interface TradeIntent {
  id: string; action: TradeAction; walletAddress: string; tradingAccountAddress: string;
  pairId?: string; longMarketId: string; shortMarketId: string;
  requestedNotionalPerLeg?: DecimalString; slippageBps: number; createdAt: number;
}
interface ExecutableLegQuote {
  marketId: string; side: 'buy' | 'sell'; quantity: DecimalString; quantityLots: string;
  expectedPrice: DecimalString; priceLimit: DecimalString;
  expectedNotionalUsd: DecimalString; estimatedFeeUsd: DecimalString; reduceOnly: boolean;
}
interface ExecutionQuote {
  id: string; intentId: string; accountAddress: string; legs: ExecutableLegQuote[];
  totalGrossNotional: DecimalString; initialNetNotional: DecimalString;
  estimatedMargin: DecimalString | null; estimatedTradingFees: DecimalString;
  estimatedNetworkFeeLamports: string; estimatedDailyFunding: DecimalString | null;
  marketSnapshotReferences: string[]; createdAt: number; expiresAt: number; warnings: string[];
}
interface RiskFinding {
  code: string; severity: 'info' | 'warning' | 'blocking'; title: string;
  message: string; marketId?: string; resolution?: string;
}
interface RiskEvaluation {
  allowed: boolean; findings: RiskFinding[]; evaluatedAt: number; accountSlot: number; quoteId: string;
}
interface ExpectedPositionChange {
  marketId: string; beforeQuantity: DecimalString; expectedAfterQuantity: DecimalString;
  expectedDirection: 'long' | 'short' | 'flat';
}
interface SimulationAssertion {
  id: string; passed: boolean; expected: string; actual: string | null; details?: string;
}
interface SimulationReport {
  passed: boolean; assertions: SimulationAssertion[]; unitsConsumed: number | null;
  programError: string | null; logs: string[]; contextSlot: number; simulatedAt: number;
}
interface PreparedTrade {
  id: string; intent: TradeIntent; quote: ExecutionQuote; riskEvaluation: RiskEvaluation;
  transactionBytes: Uint8Array; messageFingerprint: string; blockhash: string;
  lastValidBlockHeight: number; expectedChanges: ExpectedPositionChange[];
  simulation: SimulationReport; createdAt: number;
}
interface ExecutionRecord {
  id: string; intentId: string; pairId?: string; walletAddress: string; accountAddress: string;
  action: TradeAction; status: TransactionState; signature: string | null;
  messageFingerprint: string | null; blockhash: string | null; lastValidBlockHeight: number | null;
  expectedChanges: ExpectedPositionChange[]; confirmationSlot: number | null;
  errorCode: string | null; createdAt: number; updatedAt: number;
}
interface PairLeg {
  marketId: string; side: 'long' | 'short'; expectedQuantity: DecimalString;
  actualQuantity: DecimalString | null; entryPrice: DecimalString;
  openingNotionalUsd: DecimalString; realizedPnlUsd: DecimalString | null; fundingUsd: DecimalString | null;
}
interface PairRecord {
  schemaVersion: number; id: string; network: string; walletAddress: string; accountAddress: string;
  longLeg: PairLeg; shortLeg: PairLeg; status: PairStatus;
  openingSignature: string; closingSignatures: string[];
  openedAt: number; closedAt: number | null; lastReconciledAt: number | null;
}
interface PortfolioSummary {
  grossExposureUsd: DecimalString | null; netExposureUsd: DecimalString | null;
  unrealizedPnlUsd: DecimalString | null; realizedPnlUsd: DecimalString | null;
  fundingUsd: DecimalString | null; openPairCount: number; unhedgedPairCount: number;
  conflictingPairCount: number; untrackedPositionCount: number; lastReconciledAt: number | null;
}
interface CallRecord {
  id: string; longMarketId: string; shortMarketId: string; createdAt: number;
  baselineLongPrice: DecimalString; baselineShortPrice: DecimalString;
  type: 'unverified_prediction' | 'verified_trade'; openingSignature?: string;
}
interface AppError {
  code: string; message: string; retryable: boolean; requiresReconciliation: boolean;
  transactionSignature?: string; correlationId?: string;
}
```

`ExchangePosition`, `ExchangeOrder`, account references and serialized instruction types must be defined using the verified adapter. These are design contracts, not a compilable SDK package. Earlier PRD and architecture names (e.g. TradeRequest/TradeIntent, TradeQuote/ExecutionQuote, PairPosition/PairRecord) are consolidated into the canonical names above to avoid parallel schemas.

## 9. Financial calculations

### 9.1 Gap and returns

$$R_i(t)=100\left(\frac{P_i(t)}{P_i(t_0)}-1\right)$$

$$G(t)=R_L(t)-R_S(t)$$

Gap units are percentage points (pp). Both series begin at 0 using aligned valid baseline observations. A long asset falling less than the short asset is a positive gap. Example: long +8%, short +3%, equal $50 opening notionals → +5 pp gap and illustrative $2.50 gross P&L before costs.

Align timestamps and observation intervals. Do not silently forward-fill gaps or assume stocks/crypto share market sessions. When one market closes, identify the age of its last observation; use compatible observations for statistics. Reject zero/invalid baselines and show unavailable when shared history is insufficient.

### 9.2 Position sizing and quote precision

For equal notional N per leg, quantity is N / reference price (adjust for verified contract multiplier if applicable). Round down to valid base lots: floor(Q/L) × L. Recalculate actual quoted notionals, minimum order sizes and size imbalance. Proposed maximum initial imbalance: 2%; verify feasibility against market lot sizes.

Book-walk asks for buy, bids for sell, consuming only required quantity. VWAP = sum(price × quantity) / sum(quantity). Reject if full quantity cannot execute within bounds. For slippage decimal s, buy maximum = reference × (1+s); sell minimum = reference × (1−s). Round buy maximum down and sell minimum up to valid ticks so the limit is not weakened. Use fresh executable order-book reference, not an unrelated candle.

### 9.3 Exposure and P&L

Gross exposure = |Q_L P_L| + |Q_S P_S|. Net directional exposure = Q_L P_L − Q_S P_S. Equal opening notionals do not guarantee market neutrality or equal volatility. Exposure changes as prices move.

For linear contracts with appropriate multiplier:

- Long P&L = Q_L × (current price − entry price).
- Short P&L = Q_S × (entry price − current price).
- Gross pair P&L = long + short P&L.
- Net P&L = gross P&L + realized funding income − funding paid − known trading/network costs.

Use exchange accounting as authoritative where available. Distinguish realized and estimated values and avoid double-counting costs. Chart gap is not return on collateral.

### 9.4 Funding

If positive rates mean longs pay shorts, net funding per common interval = −N_L r_L + N_S r_S. Normalize each leg separately if intervals differ, then combine daily estimates. Verify actual Phoenix sign and interval conventions. If either rate/interval is unavailable, combined estimate unavailable. Never represent forecast funding as realized income.

### 9.5 Statistics (P1)

Pearson correlation = Cov(r_L,r_S)/(sigma_L sigma_S), using aligned periodic returns, not price levels. Relative-return volatility = standard deviation of periodic differences r_L−r_S. Display observation interval and sample size; insufficient data or undefined correlation returns unavailable. Correlation is not a safety guarantee.

## 10. External integrations and API contracts

| Provider | Transport | Data/operation |
|---|---|---|
| Phoenix | REST | Markets, snapshots, books, historical candles, funding |
| Phoenix | WebSocket | Live prices and supported streams |
| Solana RPC | JSON-RPC | Account reads, fees, blockhash, simulation, signed submission, confirmation |
| Wallet | Adapter | Connect, authorize, sign |

Exact Phoenix endpoint paths and response schemas are not supplied by the source; reuse the working SDK/adapter. Do not invent program IDs or endpoints.

| Method | Application endpoint | Priority |
|---|---|---|
| POST | `/api/rpc` — approved JSON-RPC forwarding | P0 |
| GET | `/api/health` — minimal health status | P0 |
| GET | `/api/markets` — cached registry | P1 |
| GET | `/api/markets/[id]/snapshot` — cached market data | P1 |
| GET | `/api/markets/[id]/candles` — cached history | P1 |

```json
{"jsonrpc":"2.0","id":"request-001","method":"getLatestBlockhash","params":[{"commitment":"confirmed"}]}
```

Candidate allowlist: `getAccountInfo`, `getMultipleAccounts`, `getBalance`, `getLatestBlockhash`, `getBlockHeight`, `getFeeForMessage`, `simulateTransaction`, `sendTransaction`, `getSignatureStatuses`, `getTransaction`. Add only methods required by verified integration. Enforce schema, method policy, bounded payloads, rate limits, upstream timeouts and secret isolation. No arbitrary upstream URL.

### 10.1 Freshness and cache policy (proposed)

| Data | Refresh | Stale behavior |
|---|---|---|
| Registry | 5 minutes | Revalidate eligibility |
| Live prices | WebSocket; warn after 10s without reliable update | Stale display |
| Order book | On demand; max age 5s | Block stale execution |
| History | 30–60s depending on interval | Timestamp display |
| Funding | 60s or provider update | Mark estimate stale |
| Account | Subscription or periodic read; fresh before trade | Block unverified execution |
| Quote | 10s initial lifetime | Requote and review |
| Transaction | Subscription or bounded polling | Preserve unresolved state |

Tune to actual provider limits. Deduplicate requests, batch where available, use unique markets, prioritize execution over decorative charts, bounded concurrency and exponential backoff with jitter. Shared streams use subscriber reference counts; reconnect with fresh snapshots and sequence-gap recovery where supported.

## 11. Atomic execution protocol

The source reports four instructions: set compute unit limit, set compute unit price, buy long market with required full fill and bounded price, sell short market with identical constraints. Both orders are one transaction, signed by the user. Preserve tested transaction format. Source reports approximately 700 bytes and 300k–950k compute units; validate actual serialized size (legacy/v0 1,232-byte limit) and compute budget (1.4m CU documented limit for cited model), not assumptions.

### 11.1 Pre-trade pipeline

1. Validate immutable intent, wallet/account authority, market IDs and eligibility.
2. Retrieve fresh account snapshot, existing positions/orders, collateral and SOL balance.
3. Generate quote, verify lot/tick rounding, liquidity and risk policy.
4. Build exact bounded full-fill instructions and transaction; verify expected programs/accounts.
5. Estimate compute; rebuild if needed, then simulate final message.
6. Decode resulting accounts and verify exact expected changes, unrelated positions, no unintended orders, no reversal on closing and compute limits.
7. Present validated review and request explicit wallet signature. If message/quote materially changes, repeat review and simulation as needed.
8. Verify signed message matches validated message; check expiry; persist intent/signature before broadcast where wallet supports separate signing.
9. Broadcast and monitor original signature. Never blindly replace an unresolved transaction.
10. Verify confirmed transaction and sufficiently fresh account state before marking pair completed.

```mermaid
sequenceDiagram
 participant U as User
 participant E as Execution
 participant Q as Quote/Risk
 participant S as Simulation
 participant W as Wallet
 participant B as Solana RPC
 participant P as Portfolio
 U->>E: Configure pair
 E->>Q: Quote and validate account
 Q-->>E: Validated quote
 E->>S: Simulate final message
 S->>B: Simulate and decode state
 B-->>S: Resulting accounts
 S-->>E: Assertions
 alt Failed
 E-->>U: Block signing
 else Passed
 E-->>U: Review
 U->>E: Approve
 E->>W: Request signature
 W-->>E: Signed message
 E->>E: Persist pending record
 E->>B: Broadcast
 E->>B: Monitor signature
 B-->>E: Confirmed result
 E->>P: Reconcile positions
 P-->>U: Verified result
 end
```

### 11.2 Implementation pseudocode

```typescript
async function openPair(intent: TradeIntent) {
  const lock = await acquireAccountTradeLock(intent.walletAddress, intent.tradingAccountAddress);
  try {
    await validateRequest(intent);
    await validateWallet(intent);
    const before = await readAccountState(intent.tradingAccountAddress);
    assertNoConflictingPositions(before, intent);
    assertNoConflictingOrders(before, intent);
    const quote = await createTradeQuote(intent);
    validateQuote(quote);
    validateRiskLimits(quote);
    validateCollateral(before, quote);
    const tx = await buildAtomicTransaction(quote);
    const simulation = await simulateTransaction(tx);
    validateSimulation({ before, simulation, quote });
    await obtainExplicitTradeReviewApproval(quote);
    assertQuoteAndBlockhashValid(quote, tx);
    const signed = await wallet.signTransaction(tx);
    assertSignedMessageMatchesValidatedMessage(signed, tx);
    assertBlockhashValid(signed);
    const record = await persistSignedTransactionRecord(signed, quote);
    const signature = await submitSignedTransaction(signed);
    await updateTransactionRecord(record.id, { signature, status: 'submitted' });
    const result = await confirmAndReconcile(record.id);
    if (result.status === 'completed') await persistVerifiedPair(result, quote);
    return result;
  } finally {
    await releaseLockIfOutcomeResolved(lock);
  }
}
```

Pseudocode function names are illustrative. The actual execution and persistence path must support reload recovery, including failures after signing and before/after broadcasting. Do not use a combined sign-and-send path without a reliable signature recovery design.

### 11.3 Transaction lifecycle and confirmation

```mermaid
stateDiagram-v2
 [*] --> Created
 Created --> Preparing
 Preparing --> SimulationFailed
 Preparing --> AwaitingSignature
 AwaitingSignature --> Cancelled
 AwaitingSignature --> Signed
 Signed --> Submitted
 Submitted --> Confirming
 Confirming --> Confirmed
 Confirming --> Failed
 Confirming --> Unknown
 Confirming --> Expired
 Unknown --> Confirming
 Unknown --> Confirmed
 Unknown --> Failed
 Unknown --> Expired
 Confirmed --> Reconciling
 Reconciling --> Completed
 Reconciling --> ReconciliationRequired
 ReconciliationRequired --> Reconciling
```

Persist signature, blockhash, lastValidBlockHeight, expected changes, wallet/account and status. Distinguish signed, submitted, confirmed, finalized and completed (verified positions). Ordinary timeouts or missing signature status do not establish failure. Check block height and original signature/history before definitive expiry; query older transaction history where necessary. Reconcile using account snapshot slot at least as recent as relevant confirmation when supported. Failed on-chain transactions may incur network fees even when trade changes revert.

One unresolved financial action per account scope (`network + wallet + tradingAccount`). Combine memory lock, cross-tab coordination and persisted pending records. Retry same signed bytes if appropriate; a replacement requires definitive resolution, fresh quote, simulation and authorization. Cross-device/external trading is not controlled by this lock.

## 12. Persistence and data ownership

| Data | Storage | Authority |
|---|---|---|
| Markets, prices, candles, funding | Temporary cache | Phoenix data |
| Positions and collateral | Account cache | Phoenix on-chain state |
| Transaction outcome | Local reference | Solana ledger |
| Pair relationships | Local repository | Outpace, verified against account |
| Preferences | Local | User |
| Keys | Wallet only | User |

Proposed keys: `outpace:v1:mainnet:{wallet}:{account}:pairs`, `...:transactions`, `outpace:v1:preferences`. IndexedDB collections if required: pairs (pairId, account/status index), executions (executionId, account/pair/signature indexes), preferences, marketCache (expiry), calls. Preserve IDs/signatures across schema migrations. Never store private keys. If durable tracking cannot be saved before broadcast, block ordinary workflow; if already broadcast, recover from original signature/account. If storage cleared, show untracked exchange positions, not an empty financial account.

# PART III — SYSTEM ARCHITECTURE

## 13. High-level architecture

```mermaid
flowchart TD
 U[Desktop/mobile users] --> UI[Application shell: Matchups, Trade, Portfolio, Learn]
 UI --> D[Market intelligence: registry, data, discovery, analytics]
 UI --> E[Trading: quote, risk, execution, simulation, lifecycle]
 UI --> P[Position management: portfolio and persistence]
 UI --> S[Sharing and observability]
 E --> D
 E --> P
 D --> X[Phoenix market/stream adapter]
 E --> A[Phoenix account/order adapter]
 P --> A
 P --> L[(Browser storage)]
 E --> W[Wallet adapter]
 W --> K[User wallet: Phantom/Solflare]
 X --> F[Phoenix REST and WebSocket]
 A --> R[Solana RPC adapter]
 E --> R
 R --> G[Server RPC gateway]
 G --> B[Solana network]
 B --> H[Phoenix on-chain program]
```

Four layers: presentation, application/domain systems, infrastructure adapters, external providers. The 16 systems below are logical modules, not independently deployed services. UI never constructs transactions or duplicates financial logic. Adapters normalize external data. Analytics failures must not unnecessarily block safe closure. Domain notifications must never independently authorize trades.

## 14. System inventory and detailed definitions

| ID | System | Priority |
|---|---|---|
| SYS-01 | Application Shell | P0 |
| SYS-02 | Wallet & Account | P0 |
| SYS-03 | Market Registry | P0 |
| SYS-04 | Market Data | P0 |
| SYS-05 | Matchup Discovery | P0 |
| SYS-06 | Pair Analytics | P0/P1 |
| SYS-07 | Trade Quote | P0 |
| SYS-08 | Risk Management | P0 |
| SYS-09 | Trade Execution | P0 |
| SYS-10 | Simulation | P0 |
| SYS-11 | Transaction Lifecycle | P0 |
| SYS-12 | Portfolio | P0 |
| SYS-13 | Persistence | P0 |
| SYS-14 | Infrastructure Gateway | P0 |
| SYS-15 | Observability | P1 (critical execution logging P0) |
| SYS-16 | Sharing | P2 |

### SYS-01 — Application Shell

Purpose: shared application structure and presentation coordination. Subsystems: navigation, layout, theme, notifications, modals, feature flags, global error boundary. Providers: configuration, wallet, market data, query, transaction and theme. Shell composes header, navigation, wallet control, alerts, page content and global overlays (trade review, transaction status, wallet modal and notifications).

```typescript
interface AppState {
  theme: 'light' | 'dark' | 'system';
  connectivity: 'online' | 'degraded' | 'offline';
  tradingMode: 'enabled' | 'simulation_only' | 'close_only' | 'disabled';
  activeModal: string | null;
}
```

Boundary: render state; never decide validity of financial transactions. Distinguish wallet, market-data, RPC, exchange and transaction errors. Acceptance: public browsing, accessible responsive layouts, global pending state and correctly isolated feature flags.

### SYS-02 — Wallet & Account

Purpose: establish wallet identity, discover compatible Phoenix account, verify authority, read balances/positions and request signatures. Wallet connection alone is not trading authorization.

Subsystems: Wallet Session Manager, Account Discovery, Balance Reader, Authority Validator, Position Reader, Signing Adapter. Inputs: wallet provider and network; outputs: account references, AccountSnapshot, signed transaction. Dependencies: wallet adapter, Phoenix account adapter, RPC.

```typescript
interface WalletAccountSystem {
  connect(providerId: string): Promise<void>;
  disconnect(): Promise<void>;
  getWalletAddress(): string | null;
  discoverAccounts(): Promise<AccountReference[]>;
  selectAccount(accountId: string): Promise<void>;
  getAccountSnapshot(): Promise<AccountSnapshot>;
  signTransaction(transaction: PreparedTransaction): Promise<SignedTransaction>;
}
```

```mermaid
stateDiagram-v2
 [*] --> Disconnected
 Disconnected --> Connecting
 Connecting --> Connected
 Connecting --> Disconnected: Rejected
 Connected --> DiscoveringAccount
 DiscoveringAccount --> AccountReady
 DiscoveringAccount --> AccountMissing
 DiscoveringAccount --> AccountUnavailable
 AccountMissing --> DiscoveringAccount: Refresh
 AccountUnavailable --> DiscoveringAccount: Retry
 AccountReady --> Disconnected
 AccountReady --> DiscoveringAccount: Account change
```

Isolate network/wallet/account records. Refresh account before open/close; validate authority; invalidate unsigned quotes on switching. Preserve pending records under original account. No seed phrases, private keys or unrestricted credentials. Missing account: explain supported onboarding. Insufficient collateral or SOL: block with understandable reason. Acceptance: correct account and authority; switch never leaks prior wallet data.

### SYS-03 — Market Registry

Purpose: canonical catalogue and eligibility of supported markets. Subsystems: loader, normalizer, symbol resolver, eligibility/classification manager, metadata cache. Output: MarketDefinition[] and indexes by ID, symbol, category and tradable IDs.

```typescript
interface MarketIndexes {
  byId: Map<string, MarketDefinition>;
  bySymbol: Map<string, string[]>;
  byCategory: Map<string, string[]>;
  tradableMarketIds: Set<string>;
}
```

Dependencies: Phoenix market adapter. Canonical identifiers, valid tick/lot/minimum/multiplier, settlement currency and trading account compatibility required. Display symbols cannot be used as execution identifiers. Revalidate stale eligibility. Acceptance: every executable market has verified metadata and compatible identifiers.

### SYS-04 — Market Data

Purpose: retrieve, normalize, cache and distribute snapshots, order books, history, funding and session status. Separate account-state reads/subscription from public market stream. Subsystems: REST loader, WebSocket manager, schema validator, normalizer, snapshot store, cache/freshness controller. Consumers: Discovery, Analytics, Quote, Portfolio.

```mermaid
flowchart LR
 A[Phoenix REST] --> C[Data adapter]
 B[Phoenix WebSocket] --> C
 C --> D[Validate and normalize]
 D --> E[Shared market cache]
 E --> F[Discovery]
 E --> G[Analytics]
 E --> H[Quotes]
 E --> I[Portfolio]
```

```typescript
interface MarketDataService {
  getMarkets(): Promise<MarketDefinition[]>;
  getSnapshot(marketId: string): Promise<MarketSnapshot>;
  getCandles(marketId: string, interval: string, from: number, to: number): Promise<Candle[]>;
  getOrderBook(marketId: string): Promise<OrderBookSnapshot>;
  subscribe(marketId: string, callback: (data: MarketSnapshot) => void): () => void;
}
interface SubscriptionRecord {
  channel: string; marketId: string; subscriberCount: number;
  status: 'subscribing' | 'active' | 'stale' | 'disconnected'; lastMessageAt: number | null;
}
interface MarketStreamManager {
  connect(): Promise<void>;
  subscribe(channel: string, marketId: string, callback: MarketDataHandler): () => void;
  unsubscribe(channel: string, marketId: string): void;
  reconnect(): Promise<void>;
  getConnectionState(): ConnectionState;
}
```

Subscription lifecycle: reuse existing subscriptions, increment count, validate incoming updates, distribute to consumers, release at zero subscribers. Reconnect with snapshot and sequence repair where supported. Cache keys: `markets`, `market:{id}`, `book:{id}`, `candles:{id}:{range}:{interval}`, `funding:{id}`, `session:{id}`. Follow §10 freshness and rate-limit policies. Acceptance: deduplicated updates, reconnection, schema/freshness awareness.

### SYS-05 — Matchup Discovery

Purpose: turn curated configuration and market history into browsable comparisons. Subsystems: curated config, theme grouping, eligibility filter, search/filter, matchup view-model builder, route resolver. Dependencies: Registry, Market Data, Analytics. Output: MatchupView[].

```mermaid
flowchart LR
 A[Curated config] --> D[Discovery engine]
 B[Registry] --> D
 C[Pair analytics] --> D
 D --> E[Cards and categories]
 D --> F[Search and custom pairs]
```

8–12 configured comparisons. With 115 markets, all unordered pairs = 115×114/2 = 6,555; directional combinations = 13,110. Do not calculate all combinations. Fetch unique markets once; default ordering editorial. Reverse pair swaps IDs and chart meaning. Acceptance: valid public cards and routes without wallet or excessive requests.

### SYS-06 — Pair Analytics

Purpose: pure financial/statistical computation, independent of Phoenix network calls. Subsystems: time-series processor, normalization/returns, gap, correlation, volatility, funding, P&L, chart transformer. Inputs: validated observations, prices, quantities, rates. Outputs: GapPoint[], PairAnalyticsResult, cost/P&L estimates. See §9 formulas and alignment policy.

```typescript
interface PairAnalyticsSystem {
  alignSeries(long: PriceObservation[], short: PriceObservation[]): AlignedObservation[];
  calculateGap(observations: AlignedObservation[]): GapPoint[];
  calculateCorrelation(observations: AlignedObservation[]): number | null;
  calculateRelativeVolatility(observations: AlignedObservation[]): number | null;
  calculateFunding(input: FundingCalculationInput): FundingEstimate;
  calculatePnl(input: PairPnlInput): PairPnlResult;
}
```

```mermaid
flowchart TD
 A[Long history] --> C[Align timestamps]
 B[Short history] --> C
 C --> D[Validate observations]
 D --> E[Normalize]
 E --> F[Gap and chart]
 D --> G[Periodic returns]
 G --> H[Correlation]
 G --> I[Relative volatility]
```

Chart interpolation: if gap changes sign between adjacent observations, find crossing fraction d1/(d1−d2), split shaded polygon at that point. Illustrative scenarios: long +6%, short +3% → +3 pp; long −3%, short −7% → +4 pp; long +4%, short +7% → −3 pp. Acceptance: correct sign, alignment, missing-data behavior and crossing color.

### SYS-07 — Trade Quote

Purpose: transform intended exposure into executable quantities, limits and estimated costs. Subsystems: intent reader, order-book reader, sizing/lot converter, liquidity estimator, price/tick-limit calculator, fee/funding/margin estimator, quote validator. Dependencies: Registry, Market Data, account/margin adapter. Output: immutable ExecutionQuote.

Pipeline: intent → fresh executable books → round quantities → consume bounded depth → VWAP/price impact → price limits → costs and collateral → validate size balance/freshness → quote. Use asks for buy, bids for sell. See §9 for calculations.

Invalidate on any change to markets, size, tolerance, wallet, account, expiration, material book change, eligibility or required account data. Do not silently requote a materially different trade after approval. Acceptance: valid lots/ticks and full-fill liquidity within approved limits.

### SYS-08 — Risk Management

Purpose: deterministic pre-trade gatekeeper, not a recommendation engine. Inputs: intent, quote, account snapshot and config; output: RiskEvaluation. Findings are info, warning or blocking. Separate opening, closing and recovery policies.

| Rule | Condition | Outcome |
|---|---|---|
| RISK-001 | Wallet disconnected | Block |
| RISK-002 | Account authority unverified | Block |
| RISK-003 | Identical markets | Block |
| RISK-004 | Unsupported combination | Block |
| RISK-005 | Opening amount above cap | Block opening |
| RISK-006 | Below market minimum | Block |
| RISK-007 | Existing conflicting position | Block opening |
| RISK-008 | Conflicting orders | Block opening |
| RISK-009 | Insufficient collateral | Block as applicable to action |
| RISK-010 | Insufficient SOL | Block |
| RISK-011 | Inadequate executable liquidity | Block |
| RISK-012 | Expired quote | Block |
| RISK-013 | Execution data stale | Block |
| RISK-014 | Unresolved transaction | Block |
| RISK-015 | Excess opening size imbalance | Block opening |
| RISK-016 | Market near session close | Warn |
| RISK-017 | Significant funding cost | Warn |
| RISK-018 | High price impact within limits | Warn |
| RISK-019 | Known access/jurisdiction restriction | Block as required |
| RISK-020 | Unexpected simulation result | Block |

```typescript
interface RiskPolicy {
  maxGrossOpeningNotionalUsd: string;
  defaultSlippageBps: number; maxSlippageBps: number;
  maxOpeningImbalanceBps: number; quoteLifetimeMs: number; maxOrderBookAgeMs: number;
  maxConcurrentTransactions: number; requireFullFill: boolean; requireSimulation: boolean;
  blockExistingPositions: boolean; blockConflictingOrders: boolean; priorityFeeCapLamports: string;
}
```

Closing retains authority, fresh actual quantity, bounds, full-fill, simulation and no-reversal requirements but does not inherit opening size/existing-position restrictions. Historical chart availability is never an execution prerequisite. Acceptance: unsafe trades blocked; legitimate risk reduction not blocked by opening-only policy.

### SYS-09 — Trade Execution

Purpose: orchestrate prepare, review, signature, broadcast and reconcile. Subsystems: Intent Manager, Instruction Builder, Transaction Compiler, Compute Manager, Simulation Coordinator, Signing Coordinator, Submission Coordinator and Execution Reconciler. Inputs: immutable TradeIntent; outputs: PreparedTrade, execution record and verified outcome. Dependencies: Quote, Risk, Wallet, Simulation, Lifecycle, Phoenix Order Adapter, RPC.

```typescript
interface TradeExecutionSystem {
  prepare(intent: TradeIntent): Promise<PreparedTrade>;
  approveAndSubmit(preparedTradeId: string): Promise<TransactionReference>;
  getStatus(transactionId: string): Promise<TransactionState>;
  reconcile(transactionId: string): Promise<ExecutionResult>;
}
```

Open: two compute instructions + required full-fill buy and sell instructions; one wallet authorization. Close: sell actual long quantity, buy actual short quantity with verified reduce-only semantics; no reversal. Recover: identify verified remaining leg, quote actual quantity, simulate elimination, authorize and reconcile. Conflicting externally modified positions require review rather than silent closure. See §11 execution sequence, pseudocode and lifecycle. Acceptance: both expected legs or neither, bounded fills, no unauthorized action.

### SYS-10 — Simulation

Purpose: validate resulting financial state, not merely absence of RPC errors. Subsystems: simulation adapter, account decoder, state comparator, compute estimator, assertion reporter. Inputs: exact prepared message, coherent pre-trade account state, expected changes. Output: SimulationReport.

| Assertion | Required result |
|---|---|
| SIM-001 | No program error |
| SIM-002 | Critical accounts decode |
| SIM-003 | Correct account identity |
| SIM-004/005 | Exact expected long/short quantity |
| SIM-006 | Expected directions |
| SIM-007 | Unrelated positions unchanged by transaction |
| SIM-008 | No unintended resting orders |
| SIM-009 | Compute within budget |
| SIM-010 | No closing reversal |
| SIM-011 | Recovery eliminates intended leg |
| SIM-012 | Message matches approved construction |

Initial simulation may estimate compute; rebuild final message with margin and resimulate before signature. Reject undecodable critical state. Compare simulated state and pre-state at compatible slots where possible. Simulation can become stale; on-chain price, full-fill and reduce-only semantics are still necessary. Acceptance: any failed assertion prevents signature request.

### SYS-11 — Transaction Lifecycle

Purpose: persist and monitor execution from creation through verified completion. Subsystems: status resolver, signature monitor, expiry checker, account lock, record repository, reload recovery. Dependencies: RPC and Persistence; publish confirmed/failed/unknown events to Execution and Portfolio.

Use §11 state machine. Confirmed is not completed until reconciled. Persist original signature before broadcast when possible. Resume pending records on reload; never create replacement blindly. Track account and confirmation slots. Generic HTTP timeout is unknown, not failed. Browser locks do not prevent transactions from other devices or exchanges. Acceptance: reload, timeout, expiry and duplicate click tests pass.

```mermaid
flowchart TD
 A[Reload] --> B[Read unresolved records]
 B --> C{Pending?}
 C -->|No| D[Refresh portfolio]
 C -->|Yes| E[Restore lock]
 E --> F[Query original signature]
 F --> G{Verified result?}
 G -->|Confirmed| H[Reconcile]
 G -->|Failed| I[Record failure]
 G -->|Unknown| J[Check expiry and history]
 J -->|Unresolved| F
 J -->|Definitively expired| K[Record expiry]
 H --> L[Release after reconciliation]
 I --> L
 K --> L
```

### SYS-12 — Portfolio

Purpose: join local logical pair records to actual Phoenix positions. Subsystems: reconciliation engine, pair-state resolver, exposure calculator, P&L aggregator, history manager and alerts. Inputs: local pair records, verified account snapshot, market data and transaction records. Outputs: reconciled pairs and PortfolioSummary. Financial state is always sourced from Phoenix.

```mermaid
erDiagram
 WALLET ||--o{ TRADING_ACCOUNT : authorizes
 TRADING_ACCOUNT ||--o{ PAIR_RECORD : owns
 PAIR_RECORD ||--|{ PAIR_LEG : contains
 MARKET ||--o{ PAIR_LEG : identifies
 TRADING_ACCOUNT ||--o{ EXCHANGE_POSITION : contains
 MARKET ||--o{ EXCHANGE_POSITION : identifies
 PAIR_RECORD ||--o{ EXECUTION_RECORD : tracks
 EXECUTION_RECORD ||--o| TRANSACTION : submits
```

```typescript
function reconcilePair(pair: PairRecord, account: AccountSnapshot): ReconciledPair {
  if (!isReliableAccountSnapshot(account)) return markUnverified(pair);
  if (hasUnresolvedExecution(pair)) return preservePendingState(pair);
  const long = findPosition(account, pair.longLeg.marketId);
  const short = findPosition(account, pair.shortLeg.marketId);
  if (hasUnexpectedDirectionOrQuantity(pair, long, short)) return markPositionConflict(pair, long, short);
  if (!long && !short) return markExternallyClosed(pair);
  if (!long || !short) return markUnhedged(pair, long, short);
  return markOpen(pair, long, short);
}
```

The conflict predicate must distinguish a missing expected leg from a present leg with unexpected quantity/direction. Reconcile on connect, account update, confirmation, app focus or refresh. Do not assign untracked positions automatically. No active market position can be counted in two active pairs in the same account. If external activity makes attribution ambiguous, flag conflict. Acceptance: open, missing, changed, both absent and unavailable states are correctly resolved; closing and recovery are safe.

### SYS-13 — Persistence

Purpose: durable local application records without a centralized database. Subsystems: pair repository, execution repository, preference store, schema migrations, storage adapter and recovery. See §12 storage policy.

```typescript
interface PairRepository {
  findById(id: string): Promise<PairRecord | null>;
  listByAccount(accountAddress: string): Promise<PairRecord[]>;
  save(pair: PairRecord): Promise<void>;
  update(id: string, changes: Partial<PairRecord>): Promise<void>;
}
interface ExecutionRepository {
  save(record: ExecutionRecord): Promise<void>;
  findUnresolved(accountAddress: string): Promise<ExecutionRecord[]>;
  findBySignature(signature: string): Promise<ExecutionRecord | null>;
}
```

Repository operations must be scoped to network, wallet and account; signatures and identifiers preserved across migration. If localStorage cannot support required atomic updates, use IndexedDB. Never claim a transaction failed solely due to persistence failure. Acceptance: reload recovery, isolation, corrupt data handling and pending record consistency.

### SYS-14 — Infrastructure Gateway

Purpose: isolate external provider protocols and protect credentials. Adapters: PhoenixMarketAdapter, PhoenixStreamAdapter, PhoenixAccountAdapter, PhoenixOrderAdapter, SolanaRpcAdapter, WalletAdapter and PersistenceAdapter.

```typescript
interface ExchangeAdapter {
  listMarkets(): Promise<MarketDefinition[]>;
  getOrderBook(marketId: string): Promise<OrderBookSnapshot>;
  getAccount(accountAddress: string): Promise<AccountSnapshot>;
  buildOrderInstruction(order: ExchangeOrderIntent): Promise<ExchangeInstruction>;
  decodeAccountState(data: Uint8Array): AccountSnapshot;
}
```

RPC gateway pipeline: HTTPS request → schema validation → origin/request policy → method allowlist → rate/payload limits → attach protected credentials → upstream request → safe response. Origin checks alone are not authentication. Provider keys remain server-only. Reads retry with bounded backoff; simulation retry only while message valid; submission retry same signed transaction when appropriate; unknown outcome monitors original signature. No generic retry constructs a new trade. Acceptance: rejects unsupported methods, invalid payloads and never exposes credentials.

### SYS-15 — Observability

Purpose: identify failures, performance bottlenecks and usage without exposing sensitive user data. Subsystems: event collector, error normalizer, performance monitor, execution logger, health monitor, privacy filter.

```typescript
interface TelemetryEvent {
  eventName: string; timestamp: number; environment: string;
  anonymousSessionId?: string; correlationId?: string; durationMs?: number;
  properties: Record<string, string | number | boolean>;
}
```

Track RPC latency/error rate, rate limits, feed staleness, reconnects, quote latency, simulation categories/compute, confirmation time, reconciliation mismatches and storage failures. Events in §20. Do not send wallet addresses, signed transaction bytes or full account data to third-party analytics by default. Acceptance: critical failures diagnosable with privacy filters.

### SYS-16 — Sharing

Purpose: render exportable prediction/verified-trade images, outside financial execution. Subsystems: call record builder, baseline/analytics reader, template, local image renderer, preview/export. Inputs: CallRecord and historical analytics. Output: image with correct label and gap. Verified-trade label requires actual execution evidence. No wallet address by default. Acceptance: correctly branded export, no accidental wallet disclosure.

## 15. Cross-system communications

Typed service calls, shared query state, subscriptions and a small internal domain event system. No distributed broker for MVP. UI state changes do not grant authorization.

```mermaid
flowchart TD
 UI[Application shell] --> D[Discovery]
 UI --> E[Execution orchestrator]
 UI --> P[Portfolio]
 D --> R[Registry]
 D --> A[Analytics]
 A --> M[Market data]
 E --> Q[Quote]
 Q --> M
 Q --> R
 E --> K[Risk]
 K --> W[Wallet/account]
 E --> S[Simulation]
 E --> W
 E --> T[Lifecycle]
 T --> P
 T --> L[Persistence]
 P --> W
 P --> M
 P --> L
 M --> G[Gateway]
 R --> G
 S --> G
 T --> G
 W --> G
```

```typescript
type DomainEvent =
  | { type: 'WALLET_CONNECTED'; wallet: string }
  | { type: 'WALLET_DISCONNECTED' }
  | { type: 'ACCOUNT_CHANGED'; accountId: string }
  | { type: 'MARKET_DATA_UPDATED' | 'MARKET_DATA_STALE'; marketId: string }
  | { type: 'QUOTE_INVALIDATED'; quoteId: string }
  | { type: 'TRANSACTION_SUBMITTED' | 'TRANSACTION_CONFIRMED' | 'TRANSACTION_FAILED'; executionId: string }
  | { type: 'PAIR_OPENED' | 'PAIR_CLOSED' | 'PAIR_UNHEDGED' | 'PAIR_CONFLICT_DETECTED'; pairId: string };
```

| Publisher/event | Subscribers |
|---|---|
| Wallet connected/changed | Account, Portfolio, Risk, Quote |
| Market updated/stale | Discovery, Analytics, Quote, Risk, UI |
| Quote invalidated | Trading UI |
| Transaction submitted | Lifecycle, Persistence, UI |
| Transaction confirmed | Execution reconciler, Portfolio |
| Pair opened/closed | Portfolio, History, Analytics, Notifications |
| Pair unhedged/conflict | Risk, Global Alerts |

## 16. Application state and frontend architecture

| State category | Location | Examples |
|---|---|---|
| UI | Component-local | Hover, tab, menu |
| Application | Client store | Active wallet, draft, transaction progress |
| Remote | Query cache | Registry, snapshots, account state |
| Durable | Browser repository | Pairs, executions, preferences |

Proposed stores: appStore (theme/mode), walletStore (identity/account), tradeDraftStore (markets/notional/tolerance), executionStore (workflow), marketStreamStore (live updates), portfolioUiStore (filters). Never duplicate authoritative account state into unrelated UI stores. Wallet changes invalidate quotes/account queries; market changes update analytics/revalidate quotes; confirmations trigger reconciliation.

Components: presentational (Button, Badge, GapChart), feature (TradePanel, PairPositionCard), page containers. Presentational components never import Phoenix SDK/transaction builder.

| Page | Components |
|---|---|
| Global | AppHeader, Navigation, WalletButton, GlobalAlerts, ThemeControl |
| Discovery | Hero, CustomPairBuilder, CategoryFilter, FeaturedMatchups, MatchupGrid, MatchupCard, GapSparkline, EducationalBanner |
| Detail | MarketViewHeadline, MarketSelector, GapChart, RangeSelector, MarketStats, TradePanel, TradePreview, RiskNotice, TransactionStatus |
| Portfolio | PortfolioSummary, ExposureAlerts, OpenPairsList, PairPositionCard, UntrackedPositions, HistoryTable, ClosePairModal, EmptyState |
| Sharing | CallCardGenerator, Preview/Export |

```typescript
useWalletSession(); useTradingAccount(); useMarketRegistry();
useMarketSnapshot(marketId); useMarketHistory(marketId, range); useOrderBook(marketId);
usePairAnalytics(longId, shortId, range); useTradeDraft(); useTradeQuote(intent);
useTradeExecution(); useTransactionStatus(executionId); usePortfolio();
usePairPosition(pairId); useExposureAlerts();
```

Hooks connect components to systems; do not duplicate domain business logic.

### 16.1 Discovery and portfolio sequence diagrams

```mermaid
sequenceDiagram
 participant U as User
 participant D as Discovery
 participant R as Registry
 participant M as Market Data
 participant P as Phoenix
 participant A as Analytics
 U->>D: Open homepage
 D->>R: Resolve curated IDs
 R-->>D: Valid definitions
 D->>M: Request unique market histories
 M->>P: Fetch uncached data
 P-->>M: Observations
 M-->>D: Normalized history
 D->>A: Calculate gaps
 A-->>D: Chart and statistics
 D-->>U: Render cards
```

```mermaid
sequenceDiagram
 participant U as User
 participant P as Portfolio
 participant L as Local repository
 participant A as Account system
 participant B as Solana RPC
 participant C as Analytics
 U->>P: Open portfolio
 P->>L: Load saved pairs
 L-->>P: Pair records
 P->>A: Retrieve current account
 A->>B: Read Phoenix account
 B-->>A: Account data
 A-->>P: Verified snapshot
 P->>P: Reconcile pairs and actual positions
 P->>C: Calculate PnL
 C-->>P: Estimates
 P-->>U: Positions and alerts
```

## 17. Backend, repository and deployment architecture

Backend responsibilities: protect RPC credentials, validate/rate-limit requests, forward allowlisted methods, expose minimal health, optionally cache public market data. No user keys, centralized user accounts, autonomous trading or mandatory trade database. API contracts in §10.

Example health response:

```json
{"status":"operational","services":{"rpc":"operational","marketData":"operational"},"checkedAt":"ISO-8601 timestamp"}
```

### 17.1 Target repository organization

```text
outpace/
├── pair-app/
│   ├── app/
│   │   ├── page.tsx
│   │   ├── trade/page.tsx
│   │   ├── trade/[long]/[short]/page.tsx
│   │   ├── portfolio/page.tsx
│   │   ├── how-it-works/page.tsx
│   │   └── api/{rpc,health}/route.ts
│   ├── systems/
│   │   ├── wallet-account/
│   │   ├── market-registry/
│   │   ├── market-data/
│   │   ├── discovery/
│   │   ├── pair-analytics/
│   │   ├── trade-quote/
│   │   ├── risk-management/
│   │   ├── trade-execution/
│   │   ├── simulation/
│   │   ├── transaction-lifecycle/
│   │   ├── portfolio/
│   │   ├── persistence/
│   │   ├── observability/
│   │   └── sharing/
│   ├── domain/{entities,contracts,events,errors,value-objects}/
│   ├── infrastructure/
│   │   ├── phoenix/{market,account,order,stream}-adapter.ts
│   │   ├── solana/{rpc-adapter,transaction-builder,confirmation-adapter}.ts
│   │   ├── wallet/
│   │   ├── storage/
│   │   └── telemetry/
│   ├── components/{ui,layout,matchups,charts,trading,portfolio}/
│   ├── hooks/
│   ├── stores/
│   ├── providers/
│   ├── config/{curated-pairs,risk-policy,feature-flags,environment}.ts
│   ├── shared/{decimal,validation,formatting,time}/
│   ├── tests/{unit,integration,e2e,fixtures}/
│   └── README.md
├── pair-test/{transaction-tests,simulation-tests,test-fixtures}/
└── docs/{PRD,ARCHITECTURE,TECHNICAL-SPEC,SECURITY,TEST-PLAN}.md
```

Example system module: `index.ts`, `execution.service.ts`, `execution.orchestrator.ts`, `execution.types.ts`, `execution.errors.ts`, `execution.test.ts`. Import through public interface. This is an incremental target structure, not inspected repository layout. Do not rewrite existing working code to satisfy folder names.

### 17.2 Deployment

```mermaid
flowchart TD
 A[Outpace domain] --> B[HTTPS/CDN/hosting]
 B --> C[Frontend]
 B --> D[Server functions: RPC gateway/health]
 C --> E[Phoenix REST/WS]
 C --> W[User wallet]
 D --> F[Solana RPC]
 F --> G[Solana/Phoenix program]
```

| Environment | Data | Execution |
|---|---|---|
| Local/development | Fixtures or live reads | Disabled by default |
| Automated test | Controlled fixtures | Mocked/simulated |
| Staging | Supported environment | Simulation by default |
| Production | Live | Explicitly enabled after validation |

Do not assume Phoenix is deployed on Devnet. Use supported test environment if available.

```dotenv
APP_ENV=production
# Server-only
SOLANA_RPC_URL=
SOLANA_RPC_API_KEY=
# Public exchange configuration (framework-specific exposure)
PHOENIX_API_URL=
PHOENIX_WS_URL=
PHOENIX_PROGRAM_ID=
SOLANA_CLUSTER=mainnet-beta
# Feature configuration
ENABLE_OPEN_PAIR=false
ENABLE_CLOSE_PAIR=false
ENABLE_CALL_CARDS=false
# Proposed risk defaults
MAX_GROSS_OPENING_NOTIONAL_USD=250
DEFAULT_SLIPPAGE_BPS=50
MAX_SLIPPAGE_BPS=100
MAX_OPENING_IMBALANCE_BPS=200
```

Names illustrative; existing environment conventions take precedence. Public flags are app safeguards, not on-chain restrictions. Use authorized staging/controlled test flag to validate before public release.

```mermaid
flowchart TD
 A[Code changes] --> B[Lint and types]
 B --> C[Unit/integration tests]
 C --> D[Build and staging deploy]
 D --> E[Simulation/E2E]
 E --> F{Checks pass?}
 F -->|No| G[Fix and repeat]
 G --> B
 F -->|Yes| H[Controlled live validation]
 H --> I{Verified?}
 I -->|Yes| J[Public release]
 I -->|No| K[Disable new openings]
```

# PART IV — SECURITY, RESILIENCE AND QUALITY

## 18. Risk and security policy

### 18.1 Proposed numerical limits

| Parameter | Default |
|---|---|
| Legs | 2 |
| Gross opening cap | $250 per pair (interpretation proposed) |
| Controlled test | $5 per leg, subject to valid minimum |
| Default / max tolerance | 50 / 100 bps |
| Initial size imbalance | max 200 bps |
| Quote/book age | 10s / 5s |
| Unresolved execution per account | 1 |
| Full fill and simulation | Required |
| Existing conflicting positions/orders | Block opening |
| Custom leverage | Disabled |
| Compute margin | target 10% within limits |
| Priority fee cap | approx. 30,000 lamports (0.00003 SOL), as reported in overview |

Existing README safety limits take precedence if stricter. These proposed values are not verified Phoenix constraints. Clarify whether original $250 cap is per leg, pair or account. Risk-reducing close must not be blocked solely because exposure exceeds opening cap.

### 18.2 Trust boundaries

```mermaid
flowchart TD
 A[Browser app] -->|Explicit authorization| W[Private wallet]
 A -->|HTTPS validated RPC| B[Outpace server: protected credentials]
 A --> C[Phoenix public data]
 B --> D[RPC provider]
 D --> E[Solana/Phoenix program]
```

Browser and external data are not inherently trusted. Wallet does not disclose signing keys. Server has no user signing authority. Blockchain and verified program rules govern financial state. Compromised frontend may still construct malicious requests; non-custodial does not eliminate security risk.

### 18.3 Security requirements and threat model

| Threat | Mitigation |
|---|---|
| Malicious transaction construction | Validate approved program IDs, accounts, authority and instruction types; verify signed message |
| Compromised market response | Runtime schemas, freshness and bounded prices |
| Duplicate submission | Account lock, original signature reconciliation |
| Stale position state | Fresh read, simulation, verified reduce-only |
| Corrupt local records | Decode/migrate safely, reconcile chain positions |
| XSS | CSP, escaping, dependency locking and vulnerability checks |
| RPC abuse | Allowlist, rate limits, payload limits, timeouts |
| Wallet/account substitution | Scoped authority validation; invalidate quotes |
| External position changes | Conflict detection; no automatic unrelated closure |
| Provider outage | Degraded modes and recovery guidance |

SEC-001–010: never request/store seed phrases or keys; never export signing material; validate program IDs; validate account authority; prohibit arbitrary instructions from API; match signed/validated message; prevent account substitution; prohibit unrelated delegation/approvals; HTTPS; explicit authorization for every trade. Server secrets never public; safe errors and logs. Runtime validate untrusted inputs. Disclose unaudited experimental status. No recommendations; data only. Verify regional/access eligibility and any invite requirements; do not bypass restrictions. Actual legal review remains outstanding.

Execution integrity: reviewed intent → validated quote → simulated exact message → wallet-authorized message → submitted message. Material changes invalidate prior approval.

### 18.4 Degraded modes and kill switch

| Mode/failure | Browse | Open | Close |
|---|---|---|---|
| Operational | Yes | Yes | Yes |
| Historical data missing | Partial | If execution inputs valid | If safe |
| Live data stale | Limited | No | Fresh executable quote required |
| RPC unavailable | Market browsing | No | No via Outpace |
| Wallet unavailable | Yes | No | No |
| Unverified account | Yes | No | No until verified |
| Open-disabled | Yes | No | If safe |
| Simulation-only | Yes | No live | Simulation only |
| Maintenance | Limited | No | No via Outpace |

If Outpace cannot close safely, inform user underlying Phoenix positions remain and may need management through supported exchange interface. No autonomous recovery or rebalancing. Failed market read: retry/cache; stream disconnect: reconnect/snapshot; stale quote: review new quote; simulation error: block; signature rejected: cancel; submission timeout: monitor original; definitive failure: reconcile; account mismatch: conflict/unverified; storage failure: recover verified state.

## 19. Error handling

| Code | Message / behavior |
|---|---|
| WALLET_DISCONNECTED | Connect your wallet to continue. |
| ACCOUNT_NOT_FOUND | Set up your Phoenix account before trading. |
| ACCESS_RESTRICTED | Trading unavailable for this account or region. |
| MARKET_UNAVAILABLE | One market is unavailable. |
| DUPLICATE_MARKET | Choose two different markets. |
| EXISTING_POSITION | You already have a position in one market. |
| INSUFFICIENT_COLLATERAL | Not enough available collateral. |
| INSUFFICIENT_SOL | SOL needed for network fees. |
| SIZE_LIMIT_EXCEEDED | Trade exceeds current limit. |
| SIZE_BELOW_MINIMUM | Size below market minimum. |
| INSUFFICIENT_LIQUIDITY | Both sides cannot fill within price limits. |
| STALE_QUOTE | Review refreshed prices. |
| SIMULATION_FAILED | Trade could not be prepared safely; nothing submitted. |
| POSITION_MISMATCH | Expected positions could not be verified. |
| SIGNATURE_REJECTED | You cancelled the transaction. |
| TRANSACTION_FAILED | Trading changes reverted; network fees may apply. |
| TRANSACTION_EXPIRED | Definitively expired; review fresh quote. |
| TRANSACTION_UNKNOWN | Still checking; do not submit again. |
| RPC_UNAVAILABLE | Network connection unavailable. |
| PAIR_UNHEDGED | Only one side remains; review exposure. |

Stable error codes, retryable/reconciliation flags and optional signature/correlation IDs via AppError. Do not show raw SDK logs as primary user message. Explicitly distinguish failure, expiry, cancellation and unknown outcomes.

## 20. Observability, non-functional requirements and metrics

### 20.1 Product and execution events

`matchups_viewed`, `matchup_opened`, `custom_pair_created`, `wallet_connected`, `trade_preparation_started`, `trade_quote_created`, `quote_generated`, `trade_reviewed`, `risk_evaluation_failed`, `simulation_succeeded`, `simulation_failed`, `simulation_completed`, `signature_requested`, `wallet_signature_requested`, `signature_rejected`, `transaction_broadcast_attempted`, `transaction_submitted`, `transaction_confirmed`, `transaction_unknown`, `position_reconciled`, `pair_opened`, `pair_closed`, `exposure_warning_shown`, `exposure_conflict_detected`, `recovery_completed`, `portfolio_viewed`, `call_card_exported`.

Deduplicate overlapping event names in implementation. Product funnel: matchup viewed → wallet connected → trade reviewed → simulation passed → pair opened → pair closed. Measure confirmed/reconciled pairs over valid attempts. Do not optimize conversion at expense of safety. Other signals: repeat portfolio visits, cards shared, safe closures, recovery frequency.

### 20.2 Performance and accessibility targets

| Metric | Proposed target |
|---|---|
| LCP | ≤2.5s |
| INP | ≤200ms |
| CLS | ≤0.1 |
| Cached market selection | ≤200ms |
| Initial chart | ≤3s |
| Quote | ≤2s |
| Simulation | ≤5s under normal RPC |
| Reconciliation | ≤5s under normal RPC |
| Transaction status feedback | Immediate upon detection |

External service latency and confirmation times are not guaranteed. Target WCAG 2.2 AA on primary flows: keyboard access, visible focus, accessible names, screen reader status, contrast, reduced motion and textual chart equivalents. Desktop Chrome P0; Safari browsing P0 (wallet compatibility separately tested); Firefox P1; Phantom/Solflare extension and iOS/Android wallet browsers P0; standalone Android Chrome wallet flow unsupported in source prototype. Show compatibility guidance.

## 21. Test architecture and acceptance matrix

Testing layers: unit → integration → E2E → controlled live verification. Fixtures should include failed instructions, stale data, changed positions, wallet rejection and ambiguous network outcomes. Unit tests do not establish actual protocol semantics.

### 21.1 Unit tests

| ID | Case / expected |
|---|---|
| UNIT-001 | Normalization starts at zero |
| UNIT-002 | Long rises faster → positive gap |
| UNIT-003 | Both decline, long less → positive gap |
| UNIT-004 | Short outperforms → negative gap |
| UNIT-005 | Lot rounding valid |
| UNIT-006 | Tick rounding never weakens limits |
| UNIT-007 | Signed combined P&L correct |
| UNIT-008 | Funding signs/intervals correct |
| UNIT-009 | Missing funding → unavailable |
| UNIT-010 | Timestamp alignment correct |
| UNIT-011 | Identical market rejected |
| UNIT-012 | Opening above cap rejected |
| UNIT-013 | Opening cap not applied to safe closing |
| UNIT-014 | Corrupt storage recovered safely |
| UNIT-015 | Wallet isolation |

### 21.2 Integration tests

| ID | Case / expected |
|---|---|
| INT-001 | Registry normalized |
| INT-002 | Stream updates relevant consumers |
| INT-003 | Reconnect with fresh snapshot |
| INT-004 | Invalid provider schema rejected |
| INT-005 | Account decoding correct |
| INT-006 | One transaction contains both correct instructions |
| INT-007 | Valid open simulation yields both expected positions |
| INT-008 | Insufficient collateral blocks signing |
| INT-009 | Failed second instruction: no trading changes |
| INT-010 | Unexpected simulated quantity rejected |
| INT-011 | Atomic close leaves both flat, no reversal |
| INT-012 | Recovery leaves remaining verified leg flat |
| INT-013 | Timeout reconciles original signature |
| INT-014 | Expiry handled before retry |
| INT-015 | Malformed RPC rejected |
| INT-016 | Existing position/order blocks conflicting opening |

### 21.3 E2E tests

P0: browse without wallet; custom pair and route; supported wallet connect; valid open and portfolio update; signature cancellation; pre-trade failure prevents signing; market change invalidates quote; duplicate click; reload during confirmation; close both; missing leg detection; remaining-leg recovery; wallet switch; supported mobile wallet; unsupported browser guidance. P1: theme and history. P2: call card export without wallet disclosure.

### 21.4 System acceptance and invariants

| ID | Invariant |
|---|---|
| INV-01 | No intended opening creates only one leg; verified execution semantics required |
| INV-02 | Signing only after final validation |
| INV-03 | Unresolved transaction never blindly replaced |
| INV-04 | Closing cannot reverse exposure |
| INV-05 | Local records never override verified positions |
| INV-06 | No double-counting of active market positions |
| INV-07 | Refresh/event never initiates financial action |
| INV-08 | Unsupported market never reaches construction |
| INV-09 | No private signing material accessible to Outpace |
| INV-10 | Success only with verified execution evidence |

Each system is complete only when its acceptance requirement in §14 and relevant tests pass. Gateway rejects unsupported requests; observability diagnoses failures; optional sharing preserves privacy.

### 21.5 Controlled real-wallet verification

Verify access and account eligibility, choose compatible sufficiently liquid markets, confirm valid minimums and available collateral; use a controlled $5-per-leg test only if valid and explicitly authorized by tester. Record initial positions; build/simulate exact trade; authorize/submit; verify signature, actual fills, quantities and fees; verify portfolio; prepare and simulate close; authorize; verify zero remaining exposure for both intended legs; compare P&L and record evidence. Test failure cases primarily through simulation/controlled testing rather than deliberately spending mainnet funds. Live trading is risky and unaudited; no tester must trade to satisfy a deadline if eligibility or safety checks fail.

# PART V — DELIVERY AND FUTURE DEVELOPMENT

## 22. Engineering backlog and schedule

### 22.1 Critical backlog (P0)

| Epic | Tasks |
|---|---|
| Foundation | Inspect repository/README; preserve tested SDK; extract reusable execution; registry/account adapters |
| Discovery | Configure 8–12 pairs; category cards; custom pair navigation |
| Analysis | Normalized chart, data alignment, live updates |
| Quote | Lot/tick validation, book depth, fees, trade review |
| Execution | Verify full-fill and closing semantics; simulation assertions; confirmation and expiry; duplicate protection |
| Portfolio | Scoped local persistence, actual account reconciliation, summaries, history foundation, atomic close/recovery |
| Infrastructure/security | Harden RPC, secrets, rate limits, flags and risk controls |
| QA | Controlled signed test, critical unit/integration/E2E, mobile/desktop |
| Release | Deploy stable build, record evidence and submit |

P1: correlation, volatility, trade history, search, educational page, refined chart interactions and telemetry. P2: cards, verified-trade label, reliable earnings calendar and downloadable performance summaries.

### 22.2 Timeline (2–8 December 2026; proposed)

| Date | Deliverable | Exit criteria |
|---|---|---|
| 2 Dec | Repository audit and early execution validation | Understand existing code, access, safety rules; attempt controlled live test if safe |
| 3 Dec | Discovery/market data | Curated cards and routing |
| 4 Dec | Trading | Review, quote, simulation, signing and confirmation |
| 5 Dec | Portfolio | Persistence, reconciliation, closure/recovery |
| 6 Dec | Integrated validation | Critical journeys pass |
| 7 Dec | Release candidate | Critical defects resolved; demo evidence recorded |
| 8 Dec | Submission | Stable deployment and materials by reported deadline |

```mermaid
flowchart TD
 A[Verify existing integration] --> B[Market/account adapters]
 B --> C[Quote and risk]
 C --> D[Execution and simulation]
 D --> E[Lifecycle]
 E --> F[Portfolio reconciliation]
 F --> G[Product integration]
 G --> H[Controlled live verification]
 H --> I[Release]
```

Discovery and visual design can proceed in parallel. Do not prioritize optional features over real execution validation.

## 23. Success criteria and release governance

| Metric | Target |
|---|---|
| Real signed open-and-close | At least one verified cycle |
| Atomic failure scenarios | All critical scenarios pass |
| Unintended partial openings / duplicates | Zero in validation tests |
| Critical reconciliation errors | Zero in designated tests |
| Critical security defects | Zero known unresolved |
| P0 tests | 100% pass |
| Primary pages | Matchups, detail, portfolio functional |
| Curated matchups | 8–12 |
| External eligible testers | 5–10, subject to access/safety |
| Independent core journey completion | Proposed ≥80% usability participants |
| User comprehension | Identify expected winner, both positions and core risk |

Hackathon demonstration: discover matchup → sentence-based trade configuration → simulate and sign → show pair portfolio → close and show verifiable Solana evidence. Demonstrate failed-leg rollback through controlled simulation. Never describe simulation as a real trade.

### 23.1 Release checklist (unverified items start unchecked)

#### Execution
- [ ] Real-wallet open and close verified
- [ ] Full-fill behavior for both legs verified
- [ ] Failed-leg rollback verified
- [ ] Pre-signature position assertions verified
- [ ] Price/lot rounding and limits verified
- [ ] Expiry and duplicate protections verified

#### Product
- [ ] Matchups and custom selection functional
- [ ] Gap calculations and charts correct
- [ ] Trade review/cost estimates functional
- [ ] Portfolio reconciliation accurate
- [ ] Remaining-leg recovery safe
- [ ] History available where supported

#### Security
- [ ] RPC credentials protected
- [ ] Wallet/account authority validated
- [ ] Opening risk cap enforced in app
- [ ] Access restrictions addressed
- [ ] Unaudited and risk disclosures visible
- [ ] Live-trading kill switch operational

#### Delivery
- [ ] Mobile and desktop wallet flows tested
- [ ] Critical automated tests pass
- [ ] Stable production build deployed
- [ ] Demo with execution evidence recorded
- [ ] Submission materials complete
- [ ] Optional call card export functional (not release-critical)

### 23.2 System delivery tracker

- [ ] Foundation: SYS-02 Wallet & Account, SYS-03 Registry, SYS-14 Gateway
- [ ] Execution: SYS-07 Quote, SYS-08 Risk, SYS-09 Execution, SYS-10 Simulation, SYS-11 Lifecycle
- [ ] Portfolio: SYS-12 Portfolio, SYS-13 Persistence
- [ ] Experience: SYS-01 Shell, SYS-04 Market Data, SYS-05 Discovery, SYS-06 Analytics
- [ ] Enhancements: SYS-15 Observability (P1), SYS-16 Sharing (P2)

## 24. Competitive positioning

The supplied overview compares Outpace to Pear on Hyperliquid and other venues. Outpace is a smaller prototype, not a novel pair-trading invention. Differentiate on sentence-based experience, relative-performance gap, Phoenix cross-market access and verified atomic full-fill execution. Pear reportedly dispatches coordinated orders and offers multi-leg baskets, advanced orders, other venues and mature features. The source does not establish whether Pear/Hyperliquid lacks atomicity. No exhaustive competitor research establishes a first Solana product claim.

| Dimension | Pear (reported in source) | Outpace MVP |
|---|---|---|
| Core | Pair/basket trading | Two-market pair trading |
| Venues | Multiple | Phoenix/Solana |
| Execution | Coordinated orders | Single transaction, full-fill semantics pending signed verification |
| Chart | Ratio | Normalized gap |
| Interface | Trading-oriented | Opinion-first sentence |
| Features | Advanced orders, baskets, rebalance | Immediate bounded orders |
| Fees | Source reports platform fees | No Outpace fee proposed; exchange/network fees apply |
| Maturity | Established product | Unaudited prototype |

## 25. Scalability and post-hackathon architecture

```mermaid
flowchart TD
 A[MVP: client + local records + RPC proxy + Phoenix] --> B[Persistent platform: API + DB + indexer + market cache]
 B --> C[Advanced protocol: verified pair registry + restricted conditional execution + multi-venue adapters]
```

| Trigger / feature | Future architecture |
|---|---|
| Cross-device recovery | Wallet-scoped database or verifiable on-chain pair registry |
| Rate-limit pressure | Shared market cache and bounded data ingestion |
| Large discovery universe | Analytics service, efficient rankings and historical data |
| High trading volume/history | Blockchain transaction indexer |
| Gap TP/SL | Price monitor and narrowly authorized conditional closure |
| Weighted pairs | Flexible sizing and risk engine |
| Beta/volatility adjustment | Regression and historical risk estimates |
| Verified calls | Timestamped verifiable records |
| Multi-venue | Exchange adapters with independently verified execution semantics |
| More than two legs | Only if atomicity and resource constraints can be preserved |

Potential future deployment: application → analytics API/indexer/restricted execution service → PostgreSQL/cache and optional Outpace program → Solana/Phoenix. Custom program requires Rust, testing and ideally audit; no unrestricted authority over user funds. Automated closing must have explicit scoped authorization. Do not assume it can be achieved without additional protocol support.

## 26. Architecture decision records

| ADR | Decision / rationale |
|---|---|
| ADR-001 | Modular monolith: minimize operational complexity |
| ADR-002 | Non-custodial: avoid centralized signing/custody |
| ADR-003 | Phoenix directly: retain prototype infrastructure |
| ADR-004 | No custom program MVP: existing two-order model, subject to semantics verification |
| ADR-005 | Browser-local pair persistence: reduce backend scope |
| ADR-006 | Canonical market IDs: avoid symbol ambiguity |
| ADR-007 | Separate analytics/execution: chart failures not execution failures |
| ADR-008 | Final pre-signature simulation: detect invalid construction |
| ADR-009 | Post-confirmation reconciliation: verify actual financial outcome |
| ADR-010 | Restrict overlapping positions: avoid pair attribution ambiguity |
| ADR-011 | Precision-safe decimals and native integer quantities |
| ADR-012 | Two legs only: preserve tested model |
| ADR-013 | No autonomous execution: explicit authorization |
| ADR-014 | Shared data subscriptions: lower rate pressure |
| ADR-015 | Unknown means unresolved: no blind retries |

## 27. Open decisions, blockers and verification limitations

| Item | Current proposal / action | Severity |
|---|---|---|
| Phoenix full-fill behavior | Verify incomplete fill rejects instruction at execution time | Critical |
| Phoenix reduce-only behavior | Verify no reversal, including concurrent/external changes | Critical |
| Signed real execution | Controlled authorized open/close test | Critical |
| Access/region/invite | Verify official eligibility before real use | Critical |
| Existing README | Inspect and adopt safety rules | Critical |
| SDK versions/framework | Pin and retain current working stack | High |
| Program ID/endpoints/account decoding | Verify against actual repository | High |
| Position aggregation | One tracked active pair per market per account | High |
| Margin/leverage/multiplier | Use authoritative exchange metadata/rules | High |
| Transaction format | Preserve tested supported format | High |
| Account onboarding | Reuse verified supported flow | Unresolved |
| Market symbols/availability | Validate curated configuration | Unresolved |
| $250 cap interpretation | Proposed gross opening notional per pair | Proposed |
| Default equal notional, 2% imbalance | Proposed; validate market minimum feasibility | Proposed |
| Funding conventions | Verify signs and intervals | Proposed |
| Cache/quote lifetime and slippage | Proposed defaults; tune to actual service | Proposed |
| Persistence upgrade | Only if existing storage inadequate | Proposed |
| Earnings data | Only if reliably supported | Deferred |
| Social predictions | Distinguish unverified call from verified trade | Proposed |

### Source and consolidation notes

- Source: uploaded `Outpace-PRD-overview.pdf`, 8 pages, prepared 2 December 2026; sections 1–5 cover product, design, comparison, Solana and limitations. Prototype implementation and competitor facts above are reported in that overview, not independent code or market verification.
- Prior conversation deliverables: original PRD; expanded PRD and technical specification; system architecture and engineering design. This document consolidates their substantive requirements. Repetitive tables and overlapping schemas are unified; interactive widgets, visual mockups, charts and checklists are converted to textual examples, Mermaid diagrams or Markdown checklists rather than reproducing interactive UI.
- References identified by overview (not newly verified for this consolidation): https://docs.phoenix.trade/ ; https://docs.pear.garden/ ; https://pear.garden/ ; https://hackathons.solana.com/hackathons/perps-and-prediction-markets . General Solana references: https://solana.com/docs/core/transactions ; https://solana.com/docs/rpc ; https://solana.com/docs/rpc/http/getsignaturestatuses .
- Actual `pair-app`, `pair-test`, README, SDK and live program implementations were not inspected in this file-creation turn. The code contracts are architectural examples with unresolved adapter types; they are not tested implementation code. No live trade was performed. General atomicity does not guarantee full-fill position semantics unless the program rejects partial fills. Browser persistence and client-side caps are not protocol-enforced guarantees.

## 28. Final definition of done

Outpace is ready when an eligible user can discover or construct a matchup, understand relative performance and costs, explicitly authorize one validated atomic two-leg opening, monitor verified pair state, recognize unexpected exposure, and safely close both or recover the remaining verified leg. All critical release tests and signed execution evidence must be available before claiming live readiness.

The five architectural pillars are Market Intelligence, Trading Infrastructure, Risk & Security, Position Management and Blockchain Integration. The 16 logical systems define their implementation boundaries. Preserve the working transaction mechanism, harden validation and recovery, and build discovery and portfolio around it. A new backend platform or custom program is not necessary for this MVP unless repository verification exposes an essential missing capability.
