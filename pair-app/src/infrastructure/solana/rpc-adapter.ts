import { wait } from "../../shared/time";

/** Minimal JSON-RPC client. In the browser it talks to the app's own /api/rpc proxy, never to a keyed URL. */
export type Rpc = <T = any>(method: string, params: unknown[]) => Promise<T>;

export class RpcError extends Error {
  constructor(message: string, readonly code?: number) { super(message); this.name = "RpcError"; }
}

export function httpRpc(url: string): Rpc {
  return async <T,>(method: string, params: unknown[]): Promise<T> => {
    for (let i = 0; ; i++) {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(25_000) });
      const j: any = await r.json().catch(() => null);
      const limited = r.status === 429 || j?.error?.code === 429;
      // Never auto-retry sendTransaction here: the lifecycle decides when resending the same bytes is safe.
      if (limited && i < 4 && method !== "sendTransaction") { await wait(1500 * (i + 1)); continue; }
      if (j?.error) throw new RpcError(j.error.message ?? "Solana network error", j.error.code);
      if (!r.ok || !j) throw new RpcError(`Solana network error (${r.status})`, r.status);
      return j.result as T;
    }
  };
}
