import { describe, expect, it } from "vitest";
import { MarketStream } from "../../src/infrastructure/phoenix/stream-adapter";

/** A fake socket that records what the stream sends (INT-002, INT-003). */
function harness() {
  const sockets: any[] = [];
  const stream = new MarketStream("wss://test", () => {
    const s: any = { readyState: 0, sent: [] as any[], send(m: string) { s.sent.push(JSON.parse(m)); }, close() { s.readyState = 3; s.onclose?.({}); }, onopen: null, onmessage: null, onclose: null, onerror: null };
    sockets.push(s);
    return s;
  });
  const open = (s = sockets.at(-1)) => { s.readyState = 1; s.onopen({}); return s; };
  return { stream, sockets, open };
}

describe("market stream", () => {
  it("subscribes once per market however many watchers there are", () => {
    const { stream, open } = harness();
    stream.watch(["NVDA"], ["NVDA"]);
    stream.watch(["NVDA"], ["NVDA"]);
    const s = open();
    expect(s.sent.filter((m: any) => m.subscription.channel === "l2Book")).toHaveLength(1);
  });
  it("delivers books and prices, and tracks liveness", () => {
    const { stream, open } = harness();
    stream.watch(["NVDA"], ["NVDA"]);
    const s = open();
    s.onmessage({ data: JSON.stringify({ channel: "l2Book", coin: "NVDA", bids: [[1, 2]], asks: [[1.1, 2]] }) });
    s.onmessage({ data: JSON.stringify({ channel: "marketStatsV2", stats: [{ symbol: "NVDA", markPrice: 156, annualizedFundingRate: 5 }] }) });
    expect(stream.snap.books.NVDA.bids).toEqual([[1, 2]]);
    expect(stream.snap.stats.NVDA).toMatchObject({ mark: 156, fundingYear: 5 });
    expect(stream.snap.lastMessageAt).toBeGreaterThan(0);
  });
  it("ignores malformed messages", () => {
    const { stream, open } = harness();
    stream.watch(["NVDA"], []);
    const s = open();
    s.onmessage({ data: "not json" });
    s.onmessage({ data: JSON.stringify({ channel: "l2Book", coin: "NVDA", bids: "oops" }) });
    expect(stream.snap.books.NVDA).toBeUndefined();
  });
  it("unsubscribes when the last watcher leaves", () => {
    const { stream, open } = harness();
    const release = stream.watch(["NVDA"], []);
    const s = open();
    release();
    expect(s.sent.at(-1)).toMatchObject({ type: "unsubscribe", subscription: { channel: "l2Book", coin: "NVDA" } });
  });
  it("marks the feed disconnected and resubscribes on a new connection", async () => {
    const { stream, sockets, open } = harness();
    stream.watch(["NVDA"], []);
    open();
    sockets[0].close();
    expect(stream.snap.connected).toBe(false);
    await new Promise((r) => setTimeout(r, 1400)); // first reconnect waits about a second
    const s2 = open(sockets[1]);
    expect(s2.sent.some((m: any) => m.subscription?.coin === "NVDA")).toBe(true);
    expect(stream.snap.connectedAt).toBeGreaterThan(0);
    release(stream);
  });
});
function release(stream: MarketStream) { (stream as any).wants.books.clear(); (stream as any).wants.stats.clear(); }
