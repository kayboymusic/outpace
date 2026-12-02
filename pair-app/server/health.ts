type Status = "operational" | "degraded" | "unavailable";

/** Minimal health check (spec §17): can this server reach Solana RPC, and can it reach Phoenix market data? */
export async function checkHealth(rpcUrl: string, phoenixUrl = "https://perp-api.phoenix.trade", fetcher: typeof fetch = fetch) {
  const probe = async (fn: () => Promise<Response>): Promise<Status> => {
    try { const r = await fn(); return r.ok ? "operational" : "degraded"; } catch { return "unavailable"; }
  };
  const [rpc, marketData] = await Promise.all([
    probe(() => fetcher(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBlockHeight", params: [] }), signal: AbortSignal.timeout(4_000) })),
    probe(() => fetcher(`${phoenixUrl}/v1/view/exchange/status`, { signal: AbortSignal.timeout(4_000) })),
  ]);
  const status: Status = rpc === "operational" && marketData === "operational" ? "operational" : rpc === "unavailable" && marketData === "unavailable" ? "unavailable" : "degraded";
  return { status, services: { rpc, marketData }, checkedAt: new Date().toISOString() };
}
