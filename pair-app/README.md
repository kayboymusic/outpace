# Outpace

Back one market against another on [Phoenix](https://phoenix.trade) perpetuals, in one signature:
"I think NVDA will beat AMD" buys NVDA and sells AMD for the same dollar amount.

Built for the Solana *Perps and Prediction Markets* hackathon. **Unaudited prototype**: trades are capped at $250 per side.

## How it stays safe

- **Both sides or neither.** Each order requires a full fill (`minBaseLotsToFill = numBaseLots`) and has a price limit.
  If either can't fill, Phoenix returns `OrderIocMinimumNotMet` and Solana reverts the whole transaction.
- **Checked before you sign.** The app simulates the transaction and only opens the wallet if the simulated
  positions are *exactly* the expected change (`matchesExpected` in `src/lib/rules.ts`).
- **Closing can't flip a position.** Closes are reduce-only, and never larger than what the pair opened or what is left.
  If one side is already gone, "Close both" becomes "Close <the remaining side>".
- **No double trades.** A signed transaction is saved before sending and resent unchanged until Solana answers.
  While the result is unknown, new trades are blocked (`src/lib/trading.ts`, `checkOutcome`).
- **No overlap.** Pairs only open in markets you don't already hold, because Phoenix keeps one position per market.
- **Live prices only.** Order books and prices come from Phoenix's WebSocket. Trading pauses if prices are over 15 seconds old.

## Run it

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

Optional: copy `.env.example` to `.env` and set `SOLANA_RPC_URL` to a private RPC.
The browser never sees it: all Solana calls go through `/api/rpc` (`server/rpcProxy.ts`),
which only allows the seven methods the app uses.

## Tests

```bash
npm test             # rules, sending/confirmation logic, RPC proxy (no network)
npm run test:live    # the app's real trade code against Phoenix's live program, by simulation only
```

The live test signs and sends nothing. It reads public account state from recent Phoenix traders, in memory only.

## Deploy

Vercel: import the folder, set `SOLANA_RPC_URL`, deploy. `api/rpc.ts` becomes the serverless proxy.
Vercel Hobby is for non-commercial use only; check the terms before adding fees.

## Layout

| Path | What it does |
|---|---|
| `src/lib/rules.ts` | Sizing, price limits, order-book fills, pair state, what to close |
| `src/lib/trading.ts` | Builds, simulates and verifies transactions; sends and confirms |
| `src/lib/live.ts` | One WebSocket for live order books and prices |
| `src/lib/data.ts` | Market list and price history (REST, with rate-limit backoff) |
| `src/lib/wallet.ts` | Wallet Standard connection (extensions and wallet in-app browsers) |
| `src/lib/store.ts` | Saves pairs and pending trades in this browser |
| `src/components/GapChart.tsx` | Both markets as % change, with the gap between them shaded |
| `server/rpcProxy.ts`, `api/rpc.ts` | RPC proxy with a method allowlist |

## Known limits

- Pairs are remembered in this browser only.
- Cross-margin markets only; isolated-only markets are hidden.
- No liquidation price yet: each side can be liquidated on its own.
- Phones: open the site inside your wallet app's browser. Android Chrome wallet signing (Mobile Wallet Adapter) isn't added yet.
- Phoenix isn't available in the US or sanctioned countries. Check its terms before trading.
