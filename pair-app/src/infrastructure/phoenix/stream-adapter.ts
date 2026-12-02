import type { OrderBook } from "../../domain/contracts";
import { env } from "../../config/environment";

// One shared WebSocket for live order books and prices, as Phoenix recommends instead of polling (spec ADR-014).
export type LiveStats = { mark: number; fundingYear: number; at: number };
export type LiveBook = OrderBook & { at: number };
export type StreamSnapshot = {
  books: Record<string, LiveBook>;
  stats: Record<string, LiveStats>;
  connected: boolean;
  /** When any message last arrived. Phoenix sends price stats about once a second, so this measures liveness. */
  lastMessageAt: number;
  /** Books received before this time came from an older connection and must not be trusted. */
  connectedAt: number;
};

type SocketLike = Pick<WebSocket, "send" | "close" | "readyState"> & {
  onopen: ((e: any) => void) | null; onmessage: ((e: { data: any }) => void) | null;
  onclose: ((e: any) => void) | null; onerror: ((e: any) => void) | null;
};
const OPEN = 1;

export class MarketStream {
  private ws: SocketLike | null = null;
  private wants = { books: new Map<string, number>(), stats: new Map<string, number>() }; // symbol -> subscriber count
  private subscribedStats: string[] = [];
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  snap: StreamSnapshot = { books: {}, stats: {}, connected: false, lastMessageAt: 0, connectedAt: 0 };

  constructor(private url: string, private makeSocket: (url: string) => SocketLike = (u) => new WebSocket(u) as unknown as SocketLike) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snap;
  private emit(patch: Partial<StreamSnapshot>) { this.snap = { ...this.snap, ...patch }; this.listeners.forEach((f) => f()); }
  private send(msg: unknown) { if (this.ws?.readyState === OPEN) this.ws.send(JSON.stringify(msg)); }

  private connect() {
    if (this.ws) return;
    const ws = (this.ws = this.makeSocket(this.url));
    ws.onopen = () => {
      this.retry = 0;
      this.emit({ connected: true, connectedAt: Date.now() });
      this.subscribedStats = [];
      this.wants.books.forEach((_, s) => this.subBook(s, true));
      this.syncStats();
    };
    ws.onmessage = (e) => {
      let m: any; try { m = JSON.parse(e.data); } catch { return; }
      const now = Date.now();
      if (m?.channel === "l2Book" && typeof m.coin === "string" && Array.isArray(m.bids) && Array.isArray(m.asks)) {
        this.emit({ lastMessageAt: now, books: { ...this.snap.books, [m.coin]: { bids: m.bids, asks: m.asks, at: now } } });
      } else if (m?.channel === "marketStatsV2" && Array.isArray(m.stats)) {
        const stats = { ...this.snap.stats };
        for (const s of m.stats) if (typeof s?.symbol === "string" && s.markPrice > 0) stats[s.symbol] = { mark: s.markPrice, fundingYear: s.annualizedFundingRate, at: now };
        this.emit({ lastMessageAt: now, stats });
      } else {
        this.emit({ lastMessageAt: now });
      }
    };
    ws.onclose = () => {
      this.ws = null;
      this.emit({ connected: false });
      if (!this.wants.books.size && !this.wants.stats.size) return;
      const wait = Math.min(15_000, 1000 * 2 ** this.retry++) * (0.75 + Math.random() * 0.5); // backoff with jitter
      this.timer = setTimeout(() => this.connect(), wait);
    };
    ws.onerror = () => ws.close();
  }
  private subBook(symbol: string, on: boolean) { this.send({ type: on ? "subscribe" : "unsubscribe", subscription: { channel: "l2Book", coin: symbol } }); }
  private syncStats() {
    const next = [...this.wants.stats.keys()].sort();
    if (next.join() === this.subscribedStats.join()) return;
    if (this.subscribedStats.length) this.send({ type: "unsubscribe", subscription: { channel: "marketStatsV2", symbols: this.subscribedStats } });
    if (next.length) this.send({ type: "subscribe", subscription: { channel: "marketStatsV2", symbols: next } });
    this.subscribedStats = this.ws?.readyState === OPEN ? next : [];
  }

  /** Reference-counted: the second watcher of a market reuses the first subscription. Returns the release function. */
  watch(books: string[], stats: string[]) {
    for (const s of books) { const n = this.wants.books.get(s) ?? 0; this.wants.books.set(s, n + 1); if (!n) this.subBook(s, true); }
    for (const s of stats) this.wants.stats.set(s, (this.wants.stats.get(s) ?? 0) + 1);
    this.syncStats(); clearTimeout(this.timer); this.connect();
    return () => {
      for (const s of books) { const n = (this.wants.books.get(s) ?? 1) - 1; if (n) this.wants.books.set(s, n); else { this.wants.books.delete(s); this.subBook(s, false); } }
      for (const s of stats) { const n = (this.wants.stats.get(s) ?? 1) - 1; if (n) this.wants.stats.set(s, n); else this.wants.stats.delete(s); }
      this.syncStats();
    };
  }
}

export const marketStream = new MarketStream(env.VITE_PHOENIX_WS_URL);
