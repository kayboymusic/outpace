# Outpace

Back one market against another on [Phoenix](https://phoenix.trade) perpetuals, in one signature:
"I think NVDA will beat AMD" buys NVDA and sells AMD for the same dollar amount.

Live at [outpace-pairs.vercel.app](https://outpace-pairs.vercel.app), in simulation mode, with paper trading on
Bitcoin vs Ethereum and NVIDIA vs AMD (a $1,000 practice balance, live Phoenix prices, no wallet needed). The project
overview is in the [main README](../README.md).

Built for the Solana *Perps and Prediction Markets* hackathon. **Unaudited prototype.** The full product and
engineering specification is in [`../docs/`](../docs/); deviations from it are recorded in
[ADR-016](../docs/ADR-016-scaffold-decisions.md).

## Run it

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

Live trading is **off by default**: the trade button simulates against Phoenix and never asks your wallet to sign.
To trade for real, copy `.env.example` to `.env.local` and set:

```dotenv
VITE_TRADING_MODE=enabled   # enabled | simulation_only | close_only | disabled
SOLANA_RPC_URL=             # optional private RPC; server-only, never prefix with VITE_
```

## How it stays safe

- **Both sides or neither.** Each order requires a full fill within a price limit. If either can't fill, Phoenix
  returns `OrderIocMinimumNotMet` and Solana reverts the whole transaction.
- **Checked before you sign.** The exact transaction is simulated, and the wallet opens only if every resulting
  position is exactly the expected change (`systems/simulation`).
- **Closing can't flip a position.** Closes are reduce-only and never larger than what the pair opened or what is left.
- **No double trades.** A signed transaction is saved before sending and resent unchanged until Solana answers.
  While the outcome is unknown, new trades are blocked, including after a reload (`systems/transaction-lifecycle`).
- **No overlap.** Pairs only open in markets you don't already hold.
- **Live prices only.** Trading pauses if the Phoenix feed goes quiet for 5 seconds.
- **Limits.** $250 gross per pair ($125 per side); price limit 0.25–1%; one unresolved trade per account.

## Layout

| Path | What lives there |
|---|---|
| `src/app/` | Router, providers, app-wide services, and the pages in `routes/`: the landing page at `/` (loads no trading code), then the app at `/matchups`, `/trade`, `/portfolio` and `/how-it-works`, each loaded on first visit |
| `src/systems/` | The spec's logical systems: registry, market data, discovery, analytics, quote, risk, execution, simulation, lifecycle, portfolio, persistence, observability, sharing |
| `src/domain/` | Canonical contracts, error codes and messages, domain events |
| `src/infrastructure/` | Phoenix (markets, stream, accounts, orders), Solana (RPC, transactions), wallet, storage adapters |
| `src/components/` | UI: layout, charts, trading, portfolio, matchups |
| `src/hooks/`, `src/stores/` | React hooks and zustand stores connecting UI to systems |
| `src/config/` | Curated pairs, risk policy, feature flags, environment |
| `server/`, `api/` | RPC proxy (method allowlist, rate limit) and health check, shared by Vercel and the dev server |
| `tests/` | `unit/` (no network), `integration/` (live simulation), `e2e/` (Playwright), `fixtures/` |

Presentational components never import the Phoenix SDK or build transactions; that happens in `systems/` and `infrastructure/`.

## Tests

```bash
npm run check        # types + unit tests + production build
npm run test:live    # real trade code against Phoenix's live program, by simulation only
npm run test:e2e     # Playwright: smoke tests on desktop and phone, plus the signing journeys (needs network)
```

The signing journeys (`tests/e2e/trading.spec.ts`) run against a production build with live trading on, at port 5174. They open, cancel, reload mid-confirmation, close, recover a missing leg and switch wallets. Market data, accounts and every simulation are real mainnet. The wallet and `sendTransaction` are fakes (`tests/e2e/support/fake-chain.ts`): the wallet writes random bytes where the signature goes, and sends are simulated rather than broadcast. Nothing can reach Solana. Public accounts of recent Phoenix traders are the read-only starting state; their addresses are cached in `test-results/` (git-ignored) and never printed.

The live test signs and sends nothing. It reads public account state from recent Phoenix traders, in memory only.
First run of E2E needs `npx playwright install chromium`.

## Deploy

Vercel: import `pair-app`, set `SOLANA_RPC_URL` (and `VITE_TRADING_MODE` when ready), deploy.
Vercel Hobby is for non-commercial use only; check the terms before adding fees.

## Known limits

- Pairs are remembered in this browser only, scoped to wallet and trading account.
- Cross-margin markets only; isolated-only markets (including gold and oil) are shown but not tradable.
- No liquidation price yet: each side can be liquidated on its own.
- Phones: open the site inside your wallet app's browser. Android Chrome Mobile Wallet Adapter isn't added yet.
- Phoenix isn't available in the US or sanctioned countries. Check its terms before trading.
