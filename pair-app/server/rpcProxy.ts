// RPC gateway (SYS-14): keeps the RPC key on the server and forwards only the calls this app makes.
export const ALLOWED = new Set([
  "getAccountInfo", "getMultipleAccounts", "getBalance", "getLatestBlockhash", "getBlockHeight", "getFeeForMessage",
  "getSignatureStatuses", "getTransaction", "simulateTransaction", "sendTransaction",
]);
const MAX_BYTES = 20_000;

/**
 * Best-effort per-client limit. It lives in one server instance's memory, so on serverless hosting each
 * instance counts separately: it slows abuse down, it doesn't stop a determined client.
 */
export function createRateLimiter({ limit = 120, windowMs = 60_000 } = {}) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (client: string, now = Date.now()): boolean => {
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k); // bound memory
    const h = hits.get(client);
    if (!h || h.resetAt <= now) { hits.set(client, { count: 1, resetAt: now + windowMs }); return true; }
    h.count++;
    return h.count <= limit;
  };
}
export const defaultLimiter = createRateLimiter();

export async function handleRpc(
  body: string, rpcUrl: string, fetcher: typeof fetch = fetch,
  opts: { client?: string; allow?: (client: string) => boolean } = {},
): Promise<{ status: number; body: string }> {
  const fail = (status: number, message: string) => ({ status, body: JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message } }) });
  if (opts.allow && !opts.allow(opts.client ?? "unknown")) return fail(429, "Too many requests. Wait a moment and try again.");
  if (body.length > MAX_BYTES) return fail(413, "Request too large");
  let req: unknown;
  try { req = JSON.parse(body); } catch { return fail(400, "Invalid JSON"); }
  // Batches are refused: they would multiply the cost of one request.
  if (!req || typeof req !== "object" || Array.isArray(req)) return fail(400, "Single requests only");
  const { method, params, id } = req as { method?: unknown; params?: unknown; id?: unknown };
  if (typeof method !== "string" || !ALLOWED.has(method)) return fail(403, "Method not allowed");
  if (params !== undefined && !Array.isArray(params)) return fail(400, "Params must be an array");
  if (id !== undefined && typeof id !== "string" && typeof id !== "number") return fail(400, "Invalid id");
  try {
    const r = await fetcher(rpcUrl, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: id ?? 1, method, params: params ?? [] }), signal: AbortSignal.timeout(20_000),
    });
    return { status: r.status, body: await r.text() };
  } catch {
    return fail(502, "Could not reach the Solana network"); // never include rpcUrl: it can contain the key
  }
}
