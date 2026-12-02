import { checkHealth } from "../server/health.js";
import { serverRpcUrl } from "../server/env.js";

export async function GET(): Promise<Response> {
  const body = await checkHealth(serverRpcUrl());
  return new Response(JSON.stringify(body), { status: body.status === "unavailable" ? 503 : 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
