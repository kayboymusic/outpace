import type { CuratedPair } from "../domain/contracts";

/**
 * Editorial matchups for the home page (spec §5.1). The order is editorial, not an investment recommendation.
 * Symbols are resolved against the live market registry; a pair whose market is missing or untradable
 * is shown as unavailable with the reason, never silently traded.
 */
export const CURATED_PAIRS: CuratedPair[] = [
  { id: "nvda-amd", slug: "NVDA/AMD", longSymbol: "NVDA", shortSymbol: "AMD", title: "NVIDIA vs AMD", description: "Two AI chip makers.", theme: "AI and chips", displayOrder: 1, featured: true, enabled: true },
  { id: "tsla-nvda", slug: "TSLA/NVDA", longSymbol: "TSLA", shortSymbol: "NVDA", title: "Tesla vs NVIDIA", description: "Autonomy bet against the chip supplier.", theme: "AI and chips", displayOrder: 2, featured: false, enabled: true },
  { id: "aapl-msft", slug: "AAPL/MSFT", longSymbol: "AAPL", shortSymbol: "MSFT", title: "Apple vs Microsoft", description: "The two largest tech platforms.", theme: "Big tech", displayOrder: 3, featured: true, enabled: true },
  { id: "googl-meta", slug: "GOOGL/META", longSymbol: "GOOGL", shortSymbol: "META", title: "Alphabet vs Meta", description: "The two biggest ad businesses.", theme: "Big tech", displayOrder: 4, featured: false, enabled: true },
  { id: "qqq-spy", slug: "QQQ/SPY", longSymbol: "QQQ", shortSymbol: "SPY", title: "Nasdaq 100 vs S&P 500", description: "Tech-heavy index against the broad market.", theme: "Big tech", displayOrder: 5, featured: false, enabled: true },
  { id: "sol-eth", slug: "SOL/ETH", longSymbol: "SOL", shortSymbol: "ETH", title: "Solana vs Ethereum", description: "Smart-contract platforms head to head.", theme: "Crypto", displayOrder: 6, featured: true, enabled: true },
  { id: "btc-eth", slug: "BTC/ETH", longSymbol: "BTC", shortSymbol: "ETH", title: "Bitcoin vs Ethereum", description: "The two largest crypto assets.", theme: "Crypto", displayOrder: 7, featured: false, enabled: true },
  { id: "spy-btc", slug: "SPY/BTC", longSymbol: "SPY", shortSymbol: "BTC", title: "S&P 500 vs Bitcoin", description: "Stocks against crypto.", theme: "Stocks vs crypto", displayOrder: 8, featured: true, enabled: true },
  { id: "nvda-btc", slug: "NVDA/BTC", longSymbol: "NVDA", shortSymbol: "BTC", title: "NVIDIA vs Bitcoin", description: "Two of the biggest momentum trades.", theme: "Stocks vs crypto", displayOrder: 9, featured: false, enabled: true },
  { id: "mstr-btc", slug: "MSTR/BTC", longSymbol: "MSTR", shortSymbol: "BTC", title: "Strategy vs Bitcoin", description: "The bitcoin treasury company against bitcoin itself.", theme: "Stocks vs crypto", displayOrder: 10, featured: false, enabled: true },
  // Gold and oil are isolated-margin-only on Phoenix (checked 2 Dec 2026). They stay listed so the reason is visible.
  { id: "gold-wtioil", slug: "GOLD/WTIOIL", longSymbol: "GOLD", shortSymbol: "WTIOIL", title: "Gold vs Oil", description: "Safe haven against growth commodity.", theme: "Safe havens", displayOrder: 11, featured: false, enabled: true },
  { id: "gold-btc", slug: "GOLD/BTC", longSymbol: "GOLD", shortSymbol: "BTC", title: "Gold vs Bitcoin", description: "Old store of value against the new one.", theme: "Safe havens", displayOrder: 12, featured: false, enabled: true },
];
