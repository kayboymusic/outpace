import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { handleRpc } from "./server/rpcProxy.ts";

// Local stand-in for api/rpc.ts, using the same handler.
const rpcDev = (url: string): Plugin => {
  // Must return nothing: Vite treats a returned function as a post-middleware hook.
  const mount = (server: { middlewares: { use: (path: string, fn: (req: any, res: any) => void) => void } }): void => {
    server.middlewares.use("/api/rpc", async (req, res) => {
      if (req.method !== "POST") { res.statusCode = 405; return res.end(); }
      let body = "";
      for await (const c of req) { body += c; if (body.length > 25_000) break; }
      const r = await handleRpc(body, url);
      res.statusCode = r.status;
      res.setHeader("content-type", "application/json");
      res.end(r.body);
    });
  };
  return { name: "rpc-dev", configureServer: mount, configurePreviewServer: mount };
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "SOLANA_");
  return { plugins: [react(), rpcDev(env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com")], server: { port: 5173, host: "127.0.0.1" }, preview: { port: 4173, host: "127.0.0.1" } };
});
