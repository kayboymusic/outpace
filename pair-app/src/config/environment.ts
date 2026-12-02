import { z } from "zod";

// Public (browser) configuration. Server-only values, like the RPC URL with its key, live in server/env.ts.
const TRADING_MODES = ["enabled", "simulation_only", "close_only", "disabled"] as const;
export type TradingMode = (typeof TRADING_MODES)[number];

const schema = z.object({
  VITE_TRADING_MODE: z.enum(TRADING_MODES).default("simulation_only"),
  VITE_PHOENIX_API_URL: z.url().default("https://perp-api.phoenix.trade"),
  VITE_PHOENIX_WS_URL: z.url().default("wss://perp-api.phoenix.trade/v1/ws"),
  VITE_SOLANA_CLUSTER: z.enum(["mainnet-beta"]).default("mainnet-beta"),
  VITE_ENABLE_CALL_CARDS: z.enum(["true", "false"]).default("false"),
});

export type PublicEnv = z.infer<typeof schema>;

/** Unknown or invalid values fall back to the safest defaults rather than crashing the app. */
export function parsePublicEnv(raw: Record<string, unknown>): PublicEnv {
  const clean = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== "" && v !== undefined));
  const parsed = schema.safeParse(clean);
  if (parsed.success) return parsed.data;
  console.warn("[outpace] invalid configuration, using safe defaults", parsed.error.issues.map((i) => i.path.join(".")));
  return schema.parse({});
}

export const env: PublicEnv = parsePublicEnv((import.meta as { env?: Record<string, unknown> }).env ?? {});
export const NETWORK = "mainnet";
