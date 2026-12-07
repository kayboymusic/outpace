import { describe, expect, it } from "vitest";
import { simulateAndVerify } from "../../src/systems/simulation";
import { RpcError, type Rpc } from "../../src/infrastructure/solana/rpc-adapter";
import { AppError } from "../../src/domain/errors";

// Providers with several nodes (Helius) can simulate on a node that hasn't seen the blockhash yet.
const base = { transaction: new Uint8Array(8), traderAddress: "T", before: new Map(), orders: [] };

function scripted(...steps: (() => unknown)[]) {
  const calls: unknown[][] = [];
  const rpc: Rpc = async (_m, params) => { calls.push(params); const step = steps[Math.min(calls.length - 1, steps.length - 1)]; return step() as any; };
  return { rpc, calls };
}

describe("simulation on a lagging RPC node", () => {
  it("asks the node to be caught up to the blockhash's slot", async () => {
    const { rpc, calls } = scripted(() => ({ value: { err: { InstructionError: [0, "Custom"] } } }));
    await expect(simulateAndVerify({ ...base, rpc, minContextSlot: 123 })).rejects.toBeInstanceOf(AppError);
    expect((calls[0][1] as { minContextSlot: number }).minContextSlot).toBe(123);
  });
  it("waits and retries when the node is behind, then reports the real answer", async () => {
    const behind = () => { throw new RpcError("Minimum context slot has not been reached", -32016); };
    const { rpc, calls } = scripted(behind, () => ({ value: { err: "BlockhashNotFound" } }), () => ({ value: { err: { InstructionError: [0, "Custom"] } } }));
    const e = await simulateAndVerify({ ...base, rpc, minContextSlot: 1 }).catch((x) => x);
    expect(calls).toHaveLength(3);
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).message).not.toMatch(/busy/); // the real failure, not the lag
  });
  it("gives up after a few tries instead of waiting forever", async () => {
    const { rpc, calls } = scripted(() => ({ value: { err: "BlockhashNotFound" } }));
    await expect(simulateAndVerify({ ...base, rpc })).rejects.toThrow(/busy/);
    expect(calls).toHaveLength(4);
  });
  it("doesn't retry other RPC errors", async () => {
    const { rpc, calls } = scripted(() => { throw new RpcError("Invalid params", -32602); });
    await expect(simulateAndVerify({ ...base, rpc })).rejects.toThrow("Invalid params");
    expect(calls).toHaveLength(1);
  });
});
