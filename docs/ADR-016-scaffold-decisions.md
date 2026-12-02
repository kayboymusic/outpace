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
