import { describe, expect, it, vi } from "vitest";
import { AppError, fromTransactionError, userMessage } from "../../src/domain/errors";
import { createEventBus } from "../../src/domain/events";
import { parsePublicEnv } from "../../src/config/environment";
import { track } from "../../src/systems/observability";

describe("errors (§19)", () => {
  it("maps Phoenix codes to stable codes and plain language", () => {
    expect(fromTransactionError({ InstructionError: [2, { Custom: 24578 }] })).toMatchObject({ code: "INSUFFICIENT_LIQUIDITY", opts: { programCode: 24578 } });
    expect(fromTransactionError({ InstructionError: [2, { Custom: 20481 }] }).code).toBe("INSUFFICIENT_COLLATERAL");
    expect(fromTransactionError({ InstructionError: [1, { Custom: 1 }] }).message).toMatch(/code 1/);
  });
  it("always says whether anything was traded", () => {
    expect(userMessage(new AppError("STALE_QUOTE", "Prices moved."))).toBe("Prices moved. Nothing was traded.");
    expect(userMessage(new Error("User rejected the request"))).toMatch(/cancelled/);
    expect(userMessage(new Error("boom"))).toMatch(/Nothing was traded/);
  });
});

describe("events", () => {
  it("delivers to subscribers and isolates a failing one", () => {
    const bus = createEventBus(), seen: string[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    bus.on("PAIR_OPENED", () => { throw new Error("bad listener"); });
    const off = bus.on("PAIR_OPENED", (e) => seen.push(e.pairId));
    bus.emit({ type: "PAIR_OPENED", pairId: "p1" });
    off();
    bus.emit({ type: "PAIR_OPENED", pairId: "p2" });
    expect(seen).toEqual(["p1"]);
    warn.mockRestore();
  });
});

describe("configuration", () => {
  it("defaults to simulation only", () => expect(parsePublicEnv({}).VITE_TRADING_MODE).toBe("simulation_only"));
  it("accepts an explicit mode", () => expect(parsePublicEnv({ VITE_TRADING_MODE: "enabled" }).VITE_TRADING_MODE).toBe("enabled"));
  it("falls back to safe defaults on bad values instead of enabling anything", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parsePublicEnv({ VITE_TRADING_MODE: "yolo" }).VITE_TRADING_MODE).toBe("simulation_only");
    warn.mockRestore();
  });
});

describe("telemetry privacy", () => {
  it("drops anything that could identify a wallet", () => {
    expect(track("x", { walletAddress: "W", signature: "S", accountKey: "K", kind: "open", units: 5 })).toEqual({ kind: "open", units: 5 });
  });
});
