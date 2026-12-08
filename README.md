# Outpace

**One-signature pair trades on Phoenix perps.** Back one market against another, such as NVIDIA vs AMD or Bitcoin vs Ethereum. Outpace buys the market you pick to win and sells the one you pick to lose, both in a single Solana transaction. Both sides fill, or nothing trades.

**Live site:** [outpace-pairs.vercel.app](https://outpace-pairs.vercel.app) · **Try it without a wallet:** [paper trade Bitcoin vs Ethereum](https://outpace-pairs.vercel.app/trade/BTC/ETH)

Built for the Solana **Perps and Prediction Markets** hackathon (December 2026).

![Outpace landing page](docs/images/landing.png)

## The problem

A pair trade is a view on a matchup, not on the whole market: "NVIDIA will beat AMD." You buy one market and sell the other for the same dollar amount, and you profit if your pick does better, whichever way the market moves.

On a perps exchange today that takes two orders, two signatures and two fills. Prices move in between. If the second order misses, you're left holding half a trade: a plain bet on the market, the exact risk a pair trade exists to remove. Then you track two positions and close them one at a time.

## What Outpace does

Outpace makes the pair the unit you trade.

1. **Pick a matchup.** Curated matchups across stocks, indexes and crypto, or any two Phoenix markets.
2. **See the gap.** Both markets on one chart over a day, a week or a month, with the gap between them shaded.
3. **Review the exact trade.** Sizes, worst prices, fees, daily funding and margin, quoted from Phoenix's live order books. Outpace builds the real transaction and simulates it on Solana mainnet before your wallet opens.
4. **Sign once.** One signature covers both orders. Portfolio shows the pair as one position with one P&L, and closes both sides together.

| Matchups | A matchup | Review |
| --- | --- | --- |
| ![Matchups page](docs/images/matchups.png) | ![Bitcoin vs Ethereum trade page](docs/images/trade.png) | ![Trade review](docs/images/review.png) |

## How a trade stays all-or-nothing

```mermaid
flowchart LR
  A[Risk checks] --> B[Build both orders<br/>into one transaction]
  B --> C[Simulate the exact bytes<br/>on mainnet]
  C --> D{Positions match<br/>what we expect?}
  D -- no --> X[Stop: the wallet never opens]
  D -- yes --> E[You sign once]
  E --> F[Send the same signed bytes<br/>until Solana answers]
  F --> G[Check positions again]
  G --> H[Pair in Portfolio]
```

- **Both sides or neither.** Each side is a Phoenix market order that must fill its full size within a price limit. If it can't, Phoenix rejects it (`OrderIocMinimumNotMet`, error 24578) and Solana reverts the whole transaction, including the side that would have filled. The guarantee comes from the chain, not from our code.
- **Checked before you sign.** The exact transaction is simulated, and the wallet opens only if the resulting positions are exactly the expected change.
- **Never traded twice.** A signed trade is saved before sending and resent only as the same signed bytes, which can land at most once. While the outcome is unknown, new trades are blocked, including after a page reload.
- **Closing can't flip a position.** Closes are reduce-only orders, also in one transaction.
- **Beta limits.** $125 per side, price limits of 0.25% to 1%, sides matched to within 2% in dollar value, one unresolved trade per account, and trading pauses if Phoenix prices go quiet for 5 seconds.

## Why Solana

Solana transactions are atomic: every instruction runs, or none does. [Phoenix](https://phoenix.trade) puts stock, index and crypto perps on one fully on-chain order book, so both sides of a matchup trade in the same place, in the same transaction. Outpace adds no on-chain program of its own; it builds transactions for Phoenix's program on mainnet.

## Architecture

```mermaid
flowchart LR
  P[Phoenix market data<br/>WebSocket] -->|live books| App
  subgraph App[Outpace app: React in the browser]
    SDK[Rise SDK builds orders]
  end
  App <-->|transaction / signature| W[Wallet<br/>Phantom, Solflare, Backpack, MetaMask]
  App -->|every Solana call| S[Outpace server /api/rpc<br/>key stays server-side, 10 allowed methods]
  S --> H[Helius RPC]
  H --> M[Solana mainnet<br/>Phoenix program]
```

- **Frontend:** React 19, Vite, React Router, TanStack Query and Zustand.
- **Trading:** Phoenix's Rise SDK for orders and account data; Wallet Standard for wallets.
- **Server:** a small RPC proxy on Vercel with a method allowlist and a rate limit, so the RPC key never reaches the browser.

## Repository

| Path | What's there |
| --- | --- |
| [`pair-app/`](pair-app/) | The app: landing page, matchups, trade screen, portfolio, the RPC proxy and all tests. Its [README](pair-app/README.md) has the full code layout and developer notes. |
| [`pair-test/`](pair-test/) | The first experiments: scripts that proved the two-order transaction opens, refuses an unfillable pair and closes, by simulation on mainnet. Nothing is signed or sent. |
| [`docs/`](docs/) | The product and engineering specification, the PRD overview and the architecture decision record. |

## Run it locally

```bash
cd pair-app
npm install
npm run dev          # http://127.0.0.1:5173
```

Live trading is off by default: the trade button simulates against Phoenix and never asks your wallet to sign. Copy `pair-app/.env.example` to `pair-app/.env.local` to set a private RPC (`SOLANA_RPC_URL`, server-only) or the trading mode.

## Tests

```bash
cd pair-app
npm run check        # types, 179 unit tests and a production build
npm run test:live    # the app's trading code against Phoenix's live program, by simulation only
npm run test:e2e     # Playwright: 17 smoke tests on desktop and phone, plus 7 signing journeys
```

The signing journeys open, cancel, reload mid-confirmation, close, recover a missing side and switch wallets. Market data, accounts and simulations are real mainnet; the wallet and `sendTransaction` are test doubles, so nothing can reach Solana.

## Status

- The live site runs in **simulation mode**. Live trading is built and tested by simulation, but switched off, and no real-money trade has been placed yet.
- **Paper trading** on Bitcoin vs Ethereum and NVIDIA vs AMD runs the whole flow with a $1,000 practice balance and live Phoenix prices.
- Unaudited. Phoenix isn't available in the US or sanctioned countries; check its terms before trading.

## What's next

- One real open and close on mainnet, then live trading with the beta caps.
- An audit before raising the caps.
- More matchups and shareable trade cards.
