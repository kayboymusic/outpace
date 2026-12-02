import { handleRpc } from "../server/rpcProxy.js";

export async function POST(request: Request): Promise<Response> {
  const r = await handleRpc(await request.text(), process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com");
  return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
