import { describe, expect, it } from "vitest";
import { ALLOWED, createRateLimiter, handleRpc } from "../../server/rpcProxy";
import { checkHealth } from "../../server/health";

const okFetch = (async () => new Response("{}")) as typeof fetch;
const call = (b: unknown, f: typeof fetch = okFetch, opts = {}) => handleRpc(typeof b === "string" ? b : JSON.stringify(b), "https://rpc.example/?api-key=SECRET", f, opts);

describe("rpc proxy (INT-015)", () => {
  it("allows the calls the app needs", async () => {
    for (const m of ["getBlockHeight", "getBalance", "getFeeForMessage", "getTransaction", "simulateTransaction"]) expect((await call({ method: m, params: [] })).status).toBe(200);
    expect(ALLOWED.size).toBe(10);
  });
  it("blocks everything else", async () => {
    expect((await call({ method: "getProgramAccounts" })).status).toBe(403);
    expect((await call([{ method: "getBlockHeight" }])).status).toBe(400);
    expect((await call("nope")).status).toBe(400);
    expect((await call("x".repeat(20_001))).status).toBe(413);
    expect((await call({ method: "getBlockHeight", params: { a: 1 } })).status).toBe(400);
    expect((await call({ method: "getBlockHeight", id: { x: 1 } })).status).toBe(400);
  });
  it("never leaks the RPC key in errors", async () => {
    const r = await call({ method: "getBlockHeight" }, (async () => { throw new Error("https://rpc.example/?api-key=SECRET failed"); }) as typeof fetch);
    expect(r.status).toBe(502);
    expect(r.body).not.toContain("SECRET");
  });
  it("rate-limits per client", async () => {
    const allow = createRateLimiter({ limit: 2, windowMs: 60_000 });
    const opts = { client: "1.2.3.4", allow };
    expect((await call({ method: "getBlockHeight" }, okFetch, opts)).status).toBe(200);
    expect((await call({ method: "getBlockHeight" }, okFetch, opts)).status).toBe(200);
    expect((await call({ method: "getBlockHeight" }, okFetch, opts)).status).toBe(429);
    expect((await call({ method: "getBlockHeight" }, okFetch, { client: "5.6.7.8", allow })).status).toBe(200);
  });
  it("resets the limit after the window", () => {
    const allow = createRateLimiter({ limit: 1, windowMs: 1000 });
    expect(allow("c", 0)).toBe(true);
    expect(allow("c", 500)).toBe(false);
    expect(allow("c", 1001)).toBe(true);
  });
});

describe("health", () => {
  it("reports operational when both upstreams answer", async () => {
    const h = await checkHealth("https://rpc", "https://phx", okFetch);
    expect(h).toMatchObject({ status: "operational", services: { rpc: "operational", marketData: "operational" } });
    expect(Date.parse(h.checkedAt)).not.toBeNaN();
  });
  it("reports degraded when one fails", async () => {
    const f = (async (u: string) => (String(u).includes("phx") ? new Response("", { status: 500 }) : new Response("{}"))) as unknown as typeof fetch;
    expect((await checkHealth("https://rpc", "https://phx", f)).status).toBe("degraded");
  });
  it("reports unavailable when both are unreachable", async () => {
    const f = (async () => { throw new Error("down"); }) as typeof fetch;
    expect((await checkHealth("https://rpc", "https://phx", f)).status).toBe("unavailable");
  });
});
