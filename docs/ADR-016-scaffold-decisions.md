# ADR-016: Scaffold decisions and deviations from the specification

**Date:** 2 December 2026 · **Status:** Accepted

The specification (`Outpace-Product-and-Engineering-Specification.md`) says the existing tested stack takes
precedence and that its values are proposals. These are the places where the scaffold differs, and why.

## 1. Vite + React Router instead of Next.js

The spec's file layout uses Next.js names (`app/page.tsx`, `app/api/rpc/route.ts`). The working prototype was
Vite + React, and its wallet, WebSocket and Phoenix SDK bundling were already tested there. Moving to Next.js
would have meant re-testing all of that under server rendering, with six days to the deadline.

- Routes live in `pair-app/src/app/routes/` and are declared in `src/app/router.tsx`.
- Server functions stay in `pair-app/api/*.ts` (Vercel) and share handlers in `pair-app/server/`.
- `vercel.json` rewrites every non-API path to `index.html`.

## 2. Freshness is judged by the live connection, not per order book

The spec proposes a 5-second maximum order-book age. Phoenix sends a book only when it changes. Measured on
2 December over 30 seconds, the longest gaps between book messages were: SOL 2.9s, NVDA 3.9s, KLAC 4.0s,
MEGA 5.1s, GOLD 5.5s, WTIOIL 7.5s, PANW 10.8s. A per-book 5s rule would block trading on quiet markets
whose books are still correct.

Instead (`systems/trade-quote/quote.ts`, `bookIsFresh`):
- some message must have arrived on the connection within 5s (price stats arrive about once a second), and
- the book must have arrived on the current connection, not one from before a reconnect.

The pre-sign simulation and each order's price limit remain the protection against an outdated quote.

## 3. Opening cap is $250 gross per pair

The prototype capped $250 **per side**. The spec proposes $250 gross per pair and says the stricter value wins.
The scaffold uses $250 gross ($125 per side). Closing is never capped (spec §5.6).

## 4. Gold and oil are listed but not tradable

`GOLD` and `WTIOIL` are isolated-margin-only on Phoenix (13 markets in total, checked 2 December). The app trades
from the cross-margin account, so the spec's GOLD/OIL and GOLD/BTC matchups are shown with the reason and
replaced in the tradable set by QQQ/SPY and MSTR/BTC. Supporting isolated subaccounts is future work.

## 5. Smaller differences

| Spec | Scaffold | Reason |
|---|---|---|
| Compute margin target 10% | 25% over simulated use | Tested value; 10% risks running out when the book changes between simulation and execution |
| Decimal.js for precision | `bigint` lots at execution, numbers for display | Execution quantities were already integer lots; no float reaches a transaction |
| Nine `PairStatus` values | Five reconciliation states | The nine-state model is the portfolio milestone; contracts are defined in `domain/contracts.ts` |
| Ranges 1H/24H/7D/30D | 1D/7D/30D | Unchanged from the prototype for now |
| Trading enabled in production after validation | Off everywhere unless `VITE_TRADING_MODE=enabled` | Safest default; the flag is the kill switch |
| Lot decimals | May be negative | PUMP, kBONK, kPEPE and kSHIB use lots of 100 units |

## 6. Trading step (added 2 December 2026)

| Topic | Decision | Reason |
|---|---|---|
| Wallet changes the transaction | If the signed message differs from the reviewed one, the wallet's version is simulated again with the same position checks; it is sent only if they pass | The spec asks for an exact match (EXEC-06). Some wallets add their own guard instructions; refusing outright could block those wallets, while re-checking still guarantees the reviewed outcome |
| Insufficient collateral (RISK-009) | Warning from an estimate (notional ÷ first-tier max leverage); simulation blocks | Phoenix's margin rules are richer than the estimate; the program's own check (error 20481) is authoritative and runs before the wallet opens |
| Invite gating | Not checked before trading | Phoenix reports `gated: true`, but traders with existing accounts show `whitelisted: false` and trade normally: the gate applies to creating an account, which this app doesn't do |
| Access (RISK-019) | Phoenix's per-account capabilities (`placeMarketOrder`, `riskIncreasingTrade`, `riskReducingTrade`) from `GET /v1/trader/state/{authority}` | Public, account-specific and maintained by Phoenix |
| Resting orders (RISK-008) | Blocked when `limitOrderMargin > 0` in either market | Trader state has no order list; margin held by limit orders shows they exist |
| Cross-tab protection | Web Locks per trading account, plus a fresh read of the saved pending trade inside the lock, plus `storage` events to refresh other tabs | Spec §11.3; another device is still outside this protection |
| Funding warning | Above 0.05% of gross exposure per day (about 18% a year) | No threshold in the spec |
| Price-impact warning | Above half the chosen price limit | No threshold in the spec |

## 7. Portfolio step (added 2 December 2026)

| Topic | Decision | Reason |
|---|---|---|
| Pair states | All nine spec states except `failed` and `pending_open` as saved pairs: a failed opening never creates a pair, and an unconfirmed opening is shown from the pending trade itself | A pair is saved only after Solana confirms it |
| Closed pairs stay closed | `closedAt` is saved once the chain shows both legs flat (or right after a verified close) | Without it, a later position in the same market, opened elsewhere, made an old pair look "one side only", and Outpace would have offered to close that unrelated position |
| Shared markets (INV-06) | The later of two active pairs using the same market is flagged as changed and can't be closed from Outpace | The positions can't be told apart, so no attribution is safer than a guess |
| Entry prices | Phoenix's own `entryPriceUsd` when its position is exactly this pair's size, else the review's estimate | Exchange accounting is authoritative (spec §9.3) |
| Funding in the portfolio | Not shown yet | Phoenix's docs give funding as signed quote lots but don't say which sign means paid; a wrong sign would turn a cost into income |
| Realized P&L in history | Not shown; history links to the opening and closing transactions | Needs Phoenix's trade history API, which is P1 |
