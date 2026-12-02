/** Server-only configuration. Never import this from src/: the RPC URL can contain an API key. */
export const serverRpcUrl = (env: Record<string, string | undefined> = process.env) =>
  env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
