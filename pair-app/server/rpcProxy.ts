// Small RPC proxy: keeps the RPC key on the server and only allows the calls this app makes.
export const ALLOWED = new Set([
  "getAccountInfo", "getMultipleAccounts", "getLatestBlockhash", "getBlockHeight",
  "getSignatureStatuses", "simulateTransaction", "sendTransaction",
]);
const MAX_BYTES = 20_000;

export async function handleRpc(body: string, rpcUrl: string, fetcher: typeof fetch = fetch): Promise<{ status: number; body: string }> {
  const fail = (status: number, message: string) => ({ status, body: JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message } }) });
  if (body.length > MAX_BYTES) return fail(413, "Request too large");
  let req: unknown;
  try { req = JSON.parse(body); } catch { return fail(400, "Invalid JSON"); }
  // Batches are refused: they would multiply the cost of one request.
  if (!req || typeof req !== "object" || Array.isArray(req)) return fail(400, "Single requests only");
  const { method, params, id } = req as { method?: unknown; params?: unknown; id?: unknown };
  if (typeof method !== "string" || !ALLOWED.has(method)) return fail(403, "Method not allowed");
  try {
    const r = await fetcher(rpcUrl, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: id ?? 1, method, params }), signal: AbortSignal.timeout(20_000),
    });
    return { status: r.status, body: await r.text() };
  } catch {
    return fail(502, "Could not reach the Solana network"); // never include rpcUrl: it can contain the key
  }
}
