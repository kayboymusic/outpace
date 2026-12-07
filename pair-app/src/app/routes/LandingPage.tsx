import { useMemo } from "react";
import { Link } from "react-router";
import { CURATED_PAIRS } from "../../config/curated-pairs";
import { MatchupCard } from "../../components/matchups/MatchupCard";
import { ThemeControl } from "../../components/layout/ThemeControl";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { useTitle } from "../../hooks/useTitle";
import { resolveMatchups } from "../../systems/discovery";

/** Matchups shown live in the hero. Crypto first: those markets trade every day, so the strip is never stale at weekends. */
const HERO_PAIRS = ["sol-eth", "btc-eth", "nvda-amd"];

/**
 * `/` — what Outpace is, before the app. Loads none of the trading code (that arrives with the app routes), only the
 * public market list and price history for the live strip.
 */
export function LandingPage() {
  useTitle("");
  return (
    <div className="lp">
      <a className="skip" href="#main">Skip to content</a>
      <header className="lp-top">
        <Link className="brand" to="/" aria-label="Outpace home">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 22 13 13l5 4 9-10" /><path className="b" d="M5 26h22" /></svg>Outpace
        </Link>
        <nav aria-label="On this page">
          <a href="#problem">The problem</a>
          <a href="#how">How it works</a>
          <a href="#why">Why a pair</a>
          <a href="#not">What this is not</a>
        </nav>
        <div className="top-actions">
          <ThemeControl />
          <Link className="primary small" to="/matchups">Open the app</Link>
        </div>
      </header>

      <main id="main">
        <section className="lp-hero">
          <p className="lp-pill"><b>Hackathon build</b>Live on Phoenix perps<span className="lp-wide">, Solana</span></p>
          <h1>Back one market against another.<span>In one signature.</span></h1>
          <p className="lp-lede">
            Think NVIDIA will beat AMD, or Solana will beat Ethereum? Outpace buys the market you pick to win and sells the one
            you pick to lose, as a single Solana transaction on Phoenix perps. You make money if your pick does better,
            whichever way the market moves.
          </p>
          <div className="lp-cta">
            <Link className="primary" to="/matchups">Open the app <Arrow /></Link>
            <a className="secondary" href="#how">How it works</a>
          </div>
          <LiveStrip />
        </section>

        <section className="lp-section" id="problem" aria-labelledby="problem-h">
          <p className="lp-eyebrow">The problem</p>
          <h2 id="problem-h">A matchup is two trades.<span>Everywhere else, you place them one at a time.</span></h2>
          <div className="lp-split">
            <div className="lp-prose">
              <p>Betting that one market beats another means buying one and selling the other, for the same amount. On a perps exchange today that's two orders, two signatures and two fills.</p>
              <p>Between them, prices move. If the second order doesn't fill, you're left holding half a trade: a plain bet on the whole market going up or down, which is exactly what you were trying to avoid.</p>
              <p><b>Outpace makes the pair the unit.</b> Both orders travel in one transaction, so they fill together or not at all.</p>
            </div>
            <ul className="lp-questions">
              <li>What if both markets fall, and the one you sold falls further?</li>
              <li>What if the second order fails after the first one filled?</li>
              <li>What if both sides were the same transaction?</li>
            </ul>
          </div>
        </section>

        <section className="lp-section" id="how" aria-labelledby="how-h">
          <p className="lp-eyebrow">How it works</p>
          <h2 id="how-h">Four steps for you.<span>One transaction underneath.</span></h2>
          <div className="lp-split lp-how">
            <ol className="lp-steps">
              <li><b>Say it as a sentence</b><p>"I think SOL will beat ETH." Start from a matchup, or pick any two of Phoenix's markets.</p></li>
              <li><b>See the gap</b><p>Both markets on one chart over a day, a week or a month, with the gap between them shaded.</p></li>
              <li><b>Review the exact trade</b><p>Sizes, worst prices, fees and funding. Outpace simulates the transaction against Phoenix before your wallet opens.</p></li>
              <li><b>Sign once</b><p>Both orders go in one transaction and must fill in full. Later, close both sides together from Portfolio.</p></li>
            </ol>
            <figure className="lp-tx" aria-label="What one Outpace transaction contains">
              <figcaption><span>One Solana transaction</span><span className="lp-tag">Both or neither</span></figcaption>
              <ol>
                <li className="long"><i aria-hidden="true" /><div><b>Buy SOL</b><span>$100, at no more than your price limit</span></div></li>
                <li className="short"><i aria-hidden="true" /><div><b>Sell ETH</b><span>$100, at no less than your price limit</span></div></li>
                <li className="done"><i aria-hidden="true" /><div><b>Settles together</b><span>If either side can't fill in full, nothing is traded</span></div></li>
              </ol>
              <p className="lp-tx-foot">Checked by simulation before you sign, and again after it lands.</p>
            </figure>
          </div>
        </section>

        <section className="lp-section" id="why" aria-labelledby="why-h">
          <p className="lp-eyebrow">Why a pair</p>
          <h2 id="why-h">You win on the gap.<span>Not on the direction.</span></h2>
          <p className="lp-prose lp-narrow">Same call, $100 on each side: you think SOL will beat ETH. Here's how it plays out whichever way crypto moves, before fees and funding.</p>
          <div className="lp-cases">
            <Case title="Crypto falls" long={-8} short={-12} />
            <Case title="Crypto rises" long={12} short={8} />
          </div>
        </section>

        <section className="lp-section" id="safe" aria-labelledby="safe-h">
          <p className="lp-eyebrow">What's actually built</p>
          <h2 id="safe-h">Not a mockup.<span>Real markets, real transactions.</span></h2>
          <p className="lp-prose lp-narrow">Outpace trades on Phoenix's live perps markets on Solana mainnet. Your keys stay in your wallet: Outpace never holds funds, and every trade needs your signature.</p>
          <dl className="lp-stats">
            <div><dt>1</dt><dd>transaction per pair: both orders, or neither</dd></div>
            <div><dt>100%</dt><dd>of trades simulated against Phoenix before your wallet opens</dd></div>
            <div><dt>$125</dt><dd>maximum per side while Outpace is in beta</dd></div>
            <div><dt>0</dt><dd>resends: a signed trade is never sent twice, even after a reload</dd></div>
          </dl>
        </section>

        <section className="lp-section" id="not" aria-labelledby="not-h">
          <p className="lp-eyebrow">What this is not</p>
          <h2 id="not-h">Said plainly.</h2>
          <ul className="lp-not">
            <li><b>Not audited.</b> Outpace is a hackathon prototype. Keep amounts small.</li>
            <li><b>Not risk-free.</b> These are leveraged perps. Each side can still be liquidated on its own, and a pair can lose more than you expect.</li>
            <li><b>Not advice.</b> Matchups are examples to explore, not recommendations. Past moves don't predict future ones.</li>
            <li><b>Not available everywhere.</b> Phoenix isn't available in the US or sanctioned countries. Check its terms before you trade.</li>
          </ul>
        </section>

        <section className="lp-final" aria-labelledby="final-h">
          <h2 id="final-h">Got a view on two markets?<span>Make it one trade.</span></h2>
          <Link className="primary" to="/matchups">Open the app <Arrow /></Link>
        </section>
      </main>

      <footer className="lp-foot">
        <span>Outpace · built for the Solana Perps and Prediction Markets hackathon</span>
        <span>Trades on <a href="https://phoenix.trade" target="_blank" rel="noreferrer">Phoenix</a> perps · <Link to="/how-it-works">How it works</Link></span>
      </footer>
    </div>
  );
}

function LiveStrip() {
  const { indexes, error } = useMarketRegistry();
  const views = useMemo(() => {
    if (!indexes) return null;
    const all = resolveMatchups(CURATED_PAIRS, indexes).flatMap((g) => g.matchups);
    return HERO_PAIRS.map((id) => all.find((m) => m.pair.id === id)).filter((m) => m?.available);
  }, [indexes]);
  if (error && !indexes) return null; // the page stands on its own without the live strip
  return (
    <div className="lp-live">
      <p className="lp-live-head"><i className="lp-dot" aria-hidden="true" />Live from Phoenix · the last 24 hours</p>
      {views ? <ul className="cards">{views.map((m) => <MatchupCard key={m!.pair.id} view={m!} />)}</ul>
        : <ul className="cards" aria-hidden="true">{HERO_PAIRS.map((id) => <li key={id} className="card lp-skeleton" />)}</ul>}
      <Link className="lp-more" to="/matchups">See all matchups <Arrow /></Link>
    </div>
  );
}

const money = (x: number) => `${x < 0 ? "−" : "+"}$${Math.abs(x)}`;
function Case({ title, long, short }: { title: string; long: number; short: number }) {
  const longPnl = long, shortPnl = -short, net = longPnl + shortPnl;
  return (
    <div className="lp-case">
      <h3>{title}</h3>
      <dl>
        <div><dt><i className="key key-long" />Bought SOL, which moved {long > 0 ? "+" : "−"}{Math.abs(long)}%</dt><dd>{money(longPnl)}</dd></div>
        <div><dt><i className="key key-short" />Sold ETH, which moved {short > 0 ? "+" : "−"}{Math.abs(short)}%</dt><dd>{money(shortPnl)}</dd></div>
        <div className="net"><dt>SOL beat ETH by {Math.abs(long - short)} points</dt><dd>{money(net)}</dd></div>
      </dl>
    </div>
  );
}

const Arrow = () => <svg className="lp-arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" /></svg>;
