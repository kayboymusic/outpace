/** Internal domain events (spec §15). Notifications only: an event never authorizes a trade by itself. */
export type DomainEvent =
  | { type: "WALLET_CONNECTED"; wallet: string }
  | { type: "WALLET_DISCONNECTED" }
  | { type: "TRANSACTION_SUBMITTED" | "TRANSACTION_CONFIRMED" | "TRANSACTION_FAILED" | "TRANSACTION_EXPIRED"; signature: string }
  | { type: "PAIR_OPENED" | "PAIR_CLOSED" | "PAIR_UNHEDGED" | "PAIR_CONFLICT_DETECTED"; pairId: string };

// Intersection, not Extract: several events share one member (e.g. PAIR_OPENED | PAIR_CLOSED).
type Handler<T extends DomainEvent["type"]> = (e: DomainEvent & { type: T }) => void;

export function createEventBus() {
  const handlers = new Map<string, Set<(e: DomainEvent) => void>>();
  return {
    on<T extends DomainEvent["type"]>(type: T, fn: Handler<T>) {
      const set = handlers.get(type) ?? new Set();
      set.add(fn as (e: DomainEvent) => void);
      handlers.set(type, set);
      return () => { set.delete(fn as (e: DomainEvent) => void); };
    },
    emit(e: DomainEvent) {
      handlers.get(e.type)?.forEach((fn) => {
        try { fn(e); } catch (err) { console.warn("[outpace] event handler failed", e.type, err); } // one bad listener can't break others
      });
    },
  };
}

export const events = createEventBus();
