import { defaultLimiter, handleRpc } from "../server/rpcProxy.js";
import { serverRpcUrl } from "../server/env.js";

export async function POST(request: Request): Promise<Response> {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const r = await handleRpc(await request.text(), serverRpcUrl(), fetch, { client, allow: defaultLimiter });
  return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
