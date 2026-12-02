import { describe, expect, it } from "vitest";
import { evaluateClosing, evaluateOpening, isBlocked } from "../../src/systems/risk-management";
import { canClose, canOpen, canSimulate } from "../../src/config/feature-flags";
import type { AccountSnapshot } from "../../src/domain/contracts";
import { market } from "./fixtures";
import { pos } from "./helpers";

const account = (positions: Record<string, bigint> = {}, collateralUsd = 100): AccountSnapshot =>
  ({ walletAddress: "W", tradingAccountAddress: "A", positions: pos(positions), collateralUsd, fetchedAt: 0 });
const open = (over: Partial<Parameters<typeof evaluateOpening>[0]> = {}) =>
  evaluateOpening({ account: account(), long: market("NVDA"), short: market("AMD"), hasPendingExecution: false, mode: "enabled", ...over });
const codes = (f: { code: string }[]) => f.map((x) => x.code);

describe("opening gate", () => {
  it("allows a clean account", () => expect(isBlocked(open())).toBe(false));
  it("blocks while the account loads, and when there is none", () => {
    expect(codes(open({ account: undefined }))).toContain("ACCOUNT_LOADING");
    expect(isBlocked(open({ account: null }))).toBe(true);
  });
  it("blocks markets already held (RISK-007)", () => {
    const f = open({ account: account({ "45": -5n }) });
    expect(isBlocked(f)).toBe(true);
    expect(f.find((x) => x.code === "EXISTING_POSITION")?.message).toMatch(/AMD/);
  });
  it("blocks while a trade is unresolved (RISK-014)", () => expect(codes(open({ hasPendingExecution: true }))).toContain("TRANSACTION_UNKNOWN"));
  it("warns, but doesn't block, on zero collateral: simulation is the final judge", () => {
    const f = open({ account: account({}, 0) });
    expect(codes(f)).toContain("INSUFFICIENT_COLLATERAL");
    expect(isBlocked(f)).toBe(false);
  });
  it("respects the trading mode", () => {
    expect(isBlocked(open({ mode: "disabled" }))).toBe(true);
    expect(isBlocked(open({ mode: "simulation_only" }))).toBe(false); // simulation still allowed
  });
});

describe("closing gate (UNIT-013)", () => {
  it("never applies opening caps or existing-position rules", () => {
    expect(isBlocked(evaluateClosing({ hasPendingExecution: false, pricesFresh: true, mode: "enabled" }))).toBe(false);
  });
  it("still needs fresh prices and no unresolved trade", () => {
    expect(isBlocked(evaluateClosing({ hasPendingExecution: false, pricesFresh: false, mode: "enabled" }))).toBe(true);
    expect(isBlocked(evaluateClosing({ hasPendingExecution: true, pricesFresh: true, mode: "enabled" }))).toBe(true);
  });
});

describe("trading modes (kill switch)", () => {
  it.each([
    ["enabled", true, true, true], ["simulation_only", false, false, true], ["close_only", false, true, true], ["disabled", false, false, false],
  ] as const)("%s: open %s, close %s, simulate %s", (mode, o, c, s) => {
    expect([canOpen(mode), canClose(mode), canSimulate(mode)]).toEqual([o, c, s]);
  });
});
