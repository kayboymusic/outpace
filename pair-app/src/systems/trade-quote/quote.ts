import type { MarketDefinition, OrderBook } from "../../domain/contracts";
import type { ErrorCode } from "../../domain/errors";
import { bpsToFraction, maxNotionalPerLegUsd, RISK_POLICY, type RiskPolicy } from "../../config/risk-policy";
import { fundingPerDay } from "../pair-analytics/funding";
import { usd } from "../../shared/format";
import { estimateFill, imbalance, lotsToUnits, matchedLots, smallestEvenUsd, type Fill } from "./sizing";

export type TimedBook = OrderBook & { at: number };
export interface FeedState { connected: boolean; lastMessageAt: number; connectedAt: number }

export interface OpenQuoteInput {
  long: MarketDefinition; short: MarketDefinition;
  longBook?: TimedBook; shortBook?: TimedBook;
  longFundingYear?: number; shortFundingYear?: number;
  notionalPerLegUsd: number; slippageBps: number;
  feed: FeedState; now: number; policy?: RiskPolicy;
}

export interface OpenQuote {
  ok: true;
  longLots: bigint; shortLots: bigint;
  longFill: Extract<Fill, { ok: true }>; shortFill: Extract<Fill, { ok: true }>;
  longUsd: number; shortUsd: number; grossUsd: number; imbalance: number;
  feesUsd: number; fundingPerDayUsd: number | null;
}
export type QuoteResult = OpenQuote | { ok: false; code: ErrorCode | "WAITING"; message: string };

/** Live books are trustworthy only while the feed is alive and the book arrived on the current connection. */
export function bookIsFresh(book: TimedBook | undefined, feed: FeedState, now: number, policy: RiskPolicy = RISK_POLICY) {
  return !!book && feed.connected && now - feed.lastMessageAt <= policy.maxFeedSilenceMs && book.at >= feed.connectedAt;
}

/** Equal-notional opening quote (spec §5.3, §9.2). Pure: same inputs, same answer. */
export function quoteOpen(i: OpenQuoteInput): QuoteResult {
  const policy = i.policy ?? RISK_POLICY;
  const fail = (code: ErrorCode | "WAITING", message: string): QuoteResult => ({ ok: false, code, message });
  if (i.long.id === i.short.id) return fail("DUPLICATE_MARKET", "Choose two different markets.");
  if (!i.long.tradable || !i.short.tradable) return fail("MARKET_UNAVAILABLE", "One of these markets can't be traded here right now.");
  if (!i.longBook || !i.shortBook)
    return fail("WAITING", i.feed.connected ? "Waiting for prices…" : "Connecting to Phoenix for live prices…");
  if (!bookIsFresh(i.longBook, i.feed, i.now, policy) || !bookIsFresh(i.shortBook, i.feed, i.now, policy))
    return fail("STALE_QUOTE", "Prices are out of date, so trading is paused until they refresh.");
  // A one-sided book is real data, not a delay: stock markets often have no sellers or no buyers outside US hours.
  const empty = !i.longBook.asks[0] ? { m: i.long, text: `Nobody is selling ${i.long.symbol} on Phoenix right now, so it can't be bought.` }
    : !i.shortBook.bids[0] ? { m: i.short, text: `Nobody is buying ${i.short.symbol} on Phoenix right now, so it can't be sold.` } : null;
  if (empty) return fail("INSUFFICIENT_LIQUIDITY", empty.m.category === "equity" || empty.m.category === "index"
    ? `${empty.text} This is common outside US market hours. Try again when the market is open.` : `${empty.text} Try again shortly.`);

  const n = i.notionalPerLegUsd, cap = maxNotionalPerLegUsd(policy);
  if (!(n >= policy.minNotionalPerLegUsd)) return fail("SIZE_BELOW_MINIMUM", `Enter at least ${usd(policy.minNotionalPerLegUsd, 0)} for each side.`);
  if (n > cap) return fail("SIZE_LIMIT_EXCEEDED", `This beta is limited to ${usd(cap, 0)} for each side (${usd(policy.maxGrossOpeningNotionalUsd, 0)} in total).`);
  if (i.slippageBps <= 0 || i.slippageBps > policy.maxSlippageBps) return fail("STALE_QUOTE", "Choose a price limit.");

  const longPrice = { price: i.longBook.asks[0][0], lotDecimals: i.long.lotDecimals };
  const shortPrice = { price: i.shortBook.bids[0][0], lotDecimals: i.short.lotDecimals };
  const [longLots, shortLots] = matchedLots(n, longPrice, shortPrice,
    { minUsd: policy.minNotionalPerLegUsd, maxUsd: cap, maxImbalance: bpsToFraction(policy.maxOpeningImbalanceBps) });
  if (longLots <= 0n || shortLots <= 0n) return fail("SIZE_BELOW_MINIMUM", "That amount is smaller than one tradable unit in one of these markets.");

  const s = bpsToFraction(i.slippageBps);
  const lf = estimateFill(i.longBook, "buy", lotsToUnits(longLots, i.long.lotDecimals), s);
  const sf = estimateFill(i.shortBook, "sell", lotsToUnits(shortLots, i.short.lotDecimals), s);
  if (!lf.ok || !sf.ok)
    return fail("INSUFFICIENT_LIQUIDITY", `There isn't enough ${!lf.ok ? i.long.symbol : i.short.symbol} on offer within your price limit. Try a smaller amount or a wider limit.`);

  const longUsd = lotsToUnits(longLots, i.long.lotDecimals) * lf.avg;
  const shortUsd = lotsToUnits(shortLots, i.short.lotDecimals) * sf.avg;
  const off = imbalance(longUsd, shortUsd);
  if (off > bpsToFraction(policy.maxOpeningImbalanceBps)) {
    const even = smallestEvenUsd(longPrice, shortPrice, bpsToFraction(policy.maxOpeningImbalanceBps), n, cap);
    return fail("SIZE_BELOW_MINIMUM", even === null
      ? "These two markets can't be sized evenly within this beta's limit."
      : `The two sides can't be sized evenly at this amount. Try ${usd(Math.ceil(even), 0)} or more on each side.`);
  }
  if (longUsd + shortUsd > policy.maxGrossOpeningNotionalUsd)
    return fail("SIZE_LIMIT_EXCEEDED", `Matching the two sides takes this just over the ${usd(policy.maxGrossOpeningNotionalUsd, 0)} limit. Try a slightly smaller amount.`);

  const funding = i.longFundingYear !== undefined && i.shortFundingYear !== undefined
    ? fundingPerDay(longUsd, shortUsd, i.longFundingYear, i.shortFundingYear) : null;
  return {
    ok: true, longLots, shortLots, longFill: lf, shortFill: sf, longUsd, shortUsd, grossUsd: longUsd + shortUsd,
    imbalance: off, feesUsd: longUsd * i.long.takerFee + shortUsd * i.short.takerFee, fundingPerDayUsd: funding,
  };
}
