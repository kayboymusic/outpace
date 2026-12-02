// Market data (SYS-04): REST history plus the shared live stream. Analytics never call Phoenix directly.
export { fetchHistory, type HistoryRange } from "../../infrastructure/phoenix/market-adapter";
export { marketStream, MarketStream, type LiveBook, type LiveStats, type StreamSnapshot } from "../../infrastructure/phoenix/stream-adapter";

export const HISTORY_RANGES = [
  { id: "1D", label: "last day" },
  { id: "7D", label: "last 7 days" },
  { id: "30D", label: "last 30 days" },
] as const;
