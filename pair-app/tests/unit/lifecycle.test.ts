import { describe, expect, it } from "vitest";
import { checkOutcome, sendAndConfirm, signatureOf } from "../../src/systems/transaction-lifecycle";
import { RpcError, type Rpc } from "../../src/infrastructure/solana/rpc-adapter";
import { fromTransactionError } from "../../src/domain/errors";

const ok = { err: null, confirmationStatus: "confirmed" };
const fake = (o: { statuses?: any[]; height?: number; send?: () => unknown }) => {
  const calls: any[] = []; let n = 0;
  const rpc = (async (m: string, p: any[]) => {
    calls.push([m, p]);
    if (m === "getSignatureStatuses") { const s = o.statuses ?? [null]; return { value: [s[Math.min(n++, s.length - 1)]] }; }
    if (m === "getBlockHeight") return o.height ?? 0;
    if (m === "sendTransaction") return o.send ? o.send() : "sig";
  }) as Rpc;
  return { rpc, sends: () => calls.filter((c) => c[0] === "sendTransaction") };
};
const tx = new Uint8Array([1, 2, 3]);

describe("never tells the user to retry while a trade could still land", () => {
  it("confirmed", async () => expect(await checkOutcome(fake({ statuses: [ok] }).rpc, "s", 100)).toEqual({ status: "confirmed" }));
  it("failed on chain", async () => expect((await checkOutcome(fake({ statuses: [{ err: { InstructionError: [2, { Custom: 24578 }] } }] }).rpc, "s", 100)).status).toBe("failed"));
  it("only 'processed' stays unknown, even after expiry", async () => expect((await checkOutcome(fake({ statuses: [{ err: null, confirmationStatus: "processed" }], height: 9999 }).rpc, "s", 100)).status).toBe("unknown"));
  it("not expired inside the safety margin", async () => expect((await checkOutcome(fake({ height: 250 }).rpc, "s", 100)).status).toBe("unknown"));
  it("expired after the margin", async () => expect((await checkOutcome(fake({ height: 251 }).rpc, "s", 100)).status).toBe("expired"));
  it("catches a trade that lands during the expiry check", async () => expect((await checkOutcome(fake({ statuses: [null, ok], height: 999 }).rpc, "s", 100)).status).toBe("confirmed"));
  it("network trouble stays unknown", async () => expect((await checkOutcome((async () => { throw new Error("down"); }) as Rpc, "s", 1)).status).toBe("unknown"));
});

describe("sending", () => {
  it("a first preflight rejection is a clean failure, sent once", async () => {
    const f = fake({ send: () => { throw new RpcError("sim failed", -32002); } });
    expect((await sendAndConfirm(f.rpc, tx, "s", 100, 5, 1)).status).toBe("failed");
    expect(f.sends()).toHaveLength(1);
  });
  it("a timeout might have been sent, so it keeps checking", async () => {
    const f = fake({ statuses: [null, ok], send: () => { throw new Error("timeout"); } });
    expect((await sendAndConfirm(f.rpc, tx, "s", 100, 500, 1)).status).toBe("confirmed");
  });
  it("a rejection after an earlier send does not count as failure", async () => {
    let n = 0; const f = fake({ send: () => { if (n++) throw new RpcError("already processed", -32002); return "s"; } });
    expect((await sendAndConfirm(f.rpc, tx, "s", 100, 15, 1)).status).toBe("unknown");
  });
  it("always resends the identical transaction", async () => {
    const f = fake({}); await sendAndConfirm(f.rpc, tx, "s", 100, 15, 1);
    expect(new Set(f.sends().map((c) => c[1][0])).size).toBe(1);
  });
});

describe("signatures and errors", () => {
  it("rejects unsigned or odd transactions", () => {
    expect(() => signatureOf(new Uint8Array(200))).toThrow();
    const unsigned = new Uint8Array(200); unsigned[0] = 1; expect(() => signatureOf(unsigned)).toThrow();
    const signed = new Uint8Array(200).fill(7); signed[0] = 1; expect(signatureOf(signed).length).toBeGreaterThan(80);
  });
  it("explains known errors", () => {
    expect(fromTransactionError({ InstructionError: [3, { Custom: 20481 }] }).message).toMatch(/collateral/);
    expect(fromTransactionError("InsufficientFundsForFee").message).toMatch(/SOL/);
    expect(fromTransactionError("InvalidAccountForFee").message).toMatch(/SOL/);
  });
});
