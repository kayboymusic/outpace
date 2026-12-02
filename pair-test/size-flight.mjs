// Builds the two-order pair trade and measures it. Nothing is signed or sent.
import { createPhoenixClient, Side } from "@ellipsis-labs/rise";
import * as kit from "@solana/kit";
const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const client = createPhoenixClient({ rpcUrl: RPC, exchangeMetadata: { stream: false }, flight: { builderAuthority: "So11111111111111111111111111111111111111112" } });
try {
  await client.exchange.ready();
  const authority = "11111111111111111111111111111112"; // placeholder, for size only
  const leg = async (symbol, side, baseUnits) => {
    const orderPacket = await client.orderPackets.buildMarketOrderPacket({ symbol, side, baseUnits });
    console.log(symbol, "lots", orderPacket.numBaseLots, "min to fill", orderPacket.minBaseLotsToFill);
    return client.ixs.buildPlaceMarketOrder({ authority, symbol, orderPacket, traderPdaIndex: 0, traderSubaccountIndex: 0 });
  };
  const a = await leg("NVDA", Side.Bid, "0.1"), b = await leg("AMD", Side.Ask, "0.1");
  for (const [n, i] of [["NVDA", a], ["AMD", b]]) console.log(n, "accounts", i.accounts.length, "data bytes", i.data.length, "program", i.programAddress);
  const uniq = new Set([...a.accounts, ...b.accounts].map(x => x.address)); console.log("unique accounts", uniq.size, "shared", a.accounts.length + b.accounts.length - uniq.size);
  const cb = kit.address("ComputeBudget111111111111111111111111111111");
  const u32 = new Uint8Array(5); u32[0] = 2; new DataView(u32.buffer).setUint32(1, 1_000_000, true);
  const u64 = new Uint8Array(9); u64[0] = 3; new DataView(u64.buffer).setBigUint64(1, 10_000n, true);
  const msg = kit.pipe(kit.createTransactionMessage({ version: 0 }),
    m => kit.setTransactionMessageFeePayer(kit.address(authority), m),
    m => kit.setTransactionMessageLifetimeUsingBlockhash({ blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0n }, m),
    m => kit.appendTransactionMessageInstructions([{ programAddress: cb, data: u32 }, { programAddress: cb, data: u64 }, a, b], m));
  const tx = kit.compileTransaction(msg);
  const bytes = kit.getTransactionEncoder().encode(tx).length;
  console.log("TRANSACTION BYTES (no lookup table):", bytes, "of 1232 =>", bytes <= 1232 ? "FITS" : "TOO BIG");
} finally { client.dispose(); }
