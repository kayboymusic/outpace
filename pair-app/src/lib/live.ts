import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Book } from "./rules";

// One WebSocket for live order books and prices, as Phoenix recommends instead of polling.
const URL = "wss://perp-api.phoenix.trade/v1/ws";
export const STALE_MS = 15_000;
export type LiveStats = { mark: number; fundingYear: number; at: number };
export type LiveBook = Book & { at: number };
type Snapshot = { books: Record<string, LiveBook>; stats: Record<string, LiveStats>; connected: boolean };

class Feed {
  private ws: WebSocket | null = null;
  private wants = { books: new Map<string, number>(), stats: new Map<string, number>() }; // symbol -> listener count
  private subscribedStats: string[] = [];
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  snap: Snapshot = { books: {}, stats: {}, connected: false };

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  private emit(patch: Partial<Snapshot>) { this.snap = { ...this.snap, ...patch }; this.listeners.forEach((f) => f()); }
  private send(msg: unknown) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg)); }

  private connect() {
    if (this.ws || typeof WebSocket === "undefined") return;
    const ws = (this.ws = new WebSocket(URL));
    ws.onopen = () => { this.retry = 0; this.emit({ connected: true }); this.subscribedStats = []; this.wants.books.forEach((_, s) => this.subBook(s, true)); this.syncStats(); };
    ws.onmessage = (e) => {
      let m: any; try { m = JSON.parse(e.data); } catch { return; }
      if (m.channel === "l2Book" && m.coin) this.emit({ books: { ...this.snap.books, [m.coin]: { bids: m.bids ?? [], asks: m.asks ?? [], at: Date.now() } } });
      else if (m.channel === "marketStatsV2" && Array.isArray(m.stats)) {
        const stats = { ...this.snap.stats };
        for (const s of m.stats) if (s.symbol && s.markPrice > 0) stats[s.symbol] = { mark: s.markPrice, fundingYear: s.annualizedFundingRate, at: Date.now() };
        this.emit({ stats });
      }
    };
    ws.onclose = () => {
      this.ws = null; this.emit({ connected: false });
      if (!this.wants.books.size && !this.wants.stats.size) return;
      const wait = Math.min(15_000, 1000 * 2 ** this.retry++) * (0.75 + Math.random() * 0.5);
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
    this.subscribedStats = this.ws?.readyState === WebSocket.OPEN ? next : [];
  }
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
const feed = new Feed();

/** Live books for `books` and live prices for `stats`. Re-renders on every update. */
export function useLive(books: string[], stats: string[]) {
  const bk = useMemo(() => [...new Set(books.filter(Boolean))].sort().join(","), [books]);
  const st = useMemo(() => [...new Set(stats.filter(Boolean))].sort().join(","), [stats]);
  useEffect(() => feed.watch(bk ? bk.split(",") : [], st ? st.split(",") : []), [bk, st]);
  return useSyncExternalStore(feed.subscribe, () => feed.snap);
}
