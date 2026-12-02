/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { defaultLimiter, handleRpc } from "./server/rpcProxy.ts";
import { checkHealth } from "./server/health.ts";

// Local stand-ins for api/rpc.ts and api/health.ts, using the same handlers.
const apiDev = (rpcUrl: string): Plugin => {
  // Must return nothing: Vite treats a returned function as a post-middleware hook.
  const mount = (server: { middlewares: { use: (path: string, fn: (req: any, res: any) => void) => void } }): void => {
    server.middlewares.use("/api/rpc", async (req, res) => {
      if (req.method !== "POST") { res.statusCode = 405; return res.end(); }
      let body = "";
      for await (const c of req) { body += c; if (body.length > 25_000) break; }
      const r = await handleRpc(body, rpcUrl, fetch, { client: req.socket?.remoteAddress ?? "local", allow: defaultLimiter });
      res.statusCode = r.status;
      res.setHeader("content-type", "application/json");
      res.end(r.body);
    });
    server.middlewares.use("/api/health", async (_req, res) => {
      const body = await checkHealth(rpcUrl);
      res.statusCode = body.status === "unavailable" ? 503 : 200;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    });
  };
  return { name: "api-dev", configureServer: mount, configurePreviewServer: mount };
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "SOLANA_");
  return {
    plugins: [react(), apiDev(env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com")],
    server: { port: 5173, host: "127.0.0.1" },
    preview: { port: 4173, host: "127.0.0.1" },
    test: { include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"], exclude: ["tests/e2e/**", "node_modules/**"] },
  };
});
