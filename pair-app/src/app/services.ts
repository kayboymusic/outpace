import { createPhoenixGateway } from "../infrastructure/phoenix/client";
import { createAccountReader } from "../infrastructure/phoenix/account-adapter";
import { httpRpc } from "../infrastructure/solana/rpc-adapter";
import { browserStore } from "../infrastructure/storage/local-storage";
import { createTradePreparer } from "../systems/trade-execution";

/** App-wide service instances. All Solana traffic goes through the app's own /api/rpc proxy. */
export const RPC_URL = new URL("/api/rpc", location.origin).href;
export const rpc = httpRpc(RPC_URL);
export const phoenix = createPhoenixGateway(RPC_URL);
export const accounts = createAccountReader(phoenix, rpc);
export const preparer = createTradePreparer({ phoenix, accounts, rpc });
export const storage = browserStore();
