import { useCallback } from "react";
import type { OrderIntent, PairRecord, PreparedTrade } from "../domain/contracts";
import { demoSignature } from "../systems/demo";
import type { TradeReview } from "../systems/trade-execution";
import { wait } from "../shared/time";
import { useDemoStore } from "../stores/demoStore";
import { useExecutionStore } from "../stores/executionStore";

/**
 * The demo matchup's version of useTradeExecution: the same steps and screens, against the sample account.
 * Nothing is built, signed or sent; the pauses stand in for simulation, the wallet and Solana.
 */
export function useDemoExecution() {
  const { setStep, setBusyPair, setNotice, setReview } = useExecutionStore.getState();

  const review = useCallback(async (kind: "open" | "close", pair: PairRecord, orders: OrderIntent[], figures: TradeReview["figures"]) => {
    setNotice(null); setReview(null); setStep("checking"); setBusyPair(kind === "close" ? pair.id : null);
    await wait(900);
    // Only the fields the review screen reads: when prices were taken and the most the network fee could be.
    const prepared = { preparedAt: Date.now(), maxNetworkFeeLamports: 15_000, lastValidBlockHeight: Number.MAX_SAFE_INTEGER } as PreparedTrade;
    setReview({ kind, pair, orders, prepared, figures });
    setStep("reviewing");
  }, [setBusyPair, setNotice, setReview, setStep]);

  const cancel = useCallback(() => { setReview(null); setStep("idle"); setBusyPair(null); }, [setBusyPair, setReview, setStep]);

  const confirm = useCallback(async () => {
    const r = useExecutionStore.getState().review;
    if (!r) return;
    setStep("signing"); await wait(1_200);
    setReview(null); setStep("sending"); await wait(1_400);
    setStep("verifying"); await wait(800);
    const { pairs, save } = useDemoStore.getState();
    const sig = demoSignature();
    if (r.kind === "open") {
      save([...pairs, { ...r.pair, openingSignature: sig }]);
      setNotice({ tone: "done", text: `Pair opened: bought ${r.pair.long.symbol}, sold ${r.pair.short.symbol}. (Demo: nothing was sent.)` });
    } else {
      save(pairs.map((x) => (x.id === r.pair.id ? { ...x, closingSignatures: [...x.closingSignatures, sig], closedAt: Date.now(), closedBy: "outpace" as const } : x)));
      setNotice({ tone: "done", text: `Closed ${r.pair.long.symbol} / ${r.pair.short.symbol}. (Demo: nothing was sent.)` });
    }
    setStep("idle"); setBusyPair(null);
  }, [setBusyPair, setNotice, setReview, setStep]);

  return { review, confirm, cancel };
}
