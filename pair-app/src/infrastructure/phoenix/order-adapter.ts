import { baseLots, OrderFlags, quoteLots, Side } from "@ellipsis-labs/rise";
import type { OrderIntent } from "../../domain/contracts";
import { AppError } from "../../domain/errors";
import { priceText } from "../../systems/trade-quote/sizing";
import type { PhoenixGateway } from "./client";

/**
 * A Phoenix market order that must fill completely within its price limit, or fail the whole transaction.
 * Verified by simulation (see tests/integration): an unfilled minimum returns OrderIocMinimumNotMet (24578),
 * and Solana reverts every instruction in the transaction.
 */
export async function buildFullFillOrder(phoenix: PhoenixGateway, wallet: string, o: OrderIntent) {
  if (o.lots <= 0n) throw new AppError("SIZE_BELOW_MINIMUM", "The amount is too small for one of these markets.");
  const p: any = await phoenix.client.orderPackets.buildMarketOrderPacket({
    symbol: o.symbol as any, side: o.side === "buy" ? Side.Bid : Side.Ask, baseUnits: "1000", // replaced below with exact lots
    priceLimitUsd: priceText(o.limitPrice), orderFlags: o.reduceOnly ? OrderFlags.ReduceOnly : OrderFlags.None,
  });
  p.numBaseLots = baseLots(o.lots);
  p.minBaseLotsToFill = baseLots(o.lots); // full fill required
  p.minQuoteLotsToFill = quoteLots(1n);
  return phoenix.client.ixs.buildPlaceMarketOrder({ authority: wallet as any, symbol: o.symbol as any, orderPacket: p, traderPdaIndex: 0, traderSubaccountIndex: 0 });
}
