import { Link } from "react-router";
import { useTitle } from "../../hooks/useTitle";

/** `/how-it-works` — one screen of plain explanation (spec §5.7). Copy to be expanded in the education milestone. */
export function HowItWorksPage() {
  useTitle("How it works");
  return (
    <article className="prose">
      <h1>How Outpace works</h1>
      <h2>One view, two positions</h2>
      <p>"I think NVDA will beat AMD" becomes a long position in NVDA and a short position in AMD, for the same dollar amount. You make money if NVDA does better than AMD, whether the market rises or falls.</p>
      <h2>Both sides or neither</h2>
      <p>Both orders go in one Solana transaction. Each must fill completely within your price limit, or the whole transaction is undone and neither position is opened. Before your wallet opens, Outpace simulates the exact transaction and checks the result.</p>
      <h2>What can still go wrong</h2>
      <p>Filling together doesn't keep the pair together. Either side can be liquidated on its own, funding is paid or received every hour, and prices can move between your review and the fill, within your limit. Trading fees and Solana network fees apply, even to a failed transaction.</p>
      <h2>Your wallet, your keys</h2>
      <p>Outpace never holds your funds or keys. Positions live in your own Phoenix account, and every trade needs your approval in your wallet.</p>
      <h2>Not financial advice</h2>
      <p>Outpace is an unaudited hackathon prototype. Matchups are examples, not recommendations. Phoenix isn't available in the US or sanctioned countries.</p>
      <p><Link to="/matchups">Explore matchups</Link></p>
    </article>
  );
}
