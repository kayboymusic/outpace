import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/inter";
import "../../styles/landing.css";
import { CURATED_PAIRS } from "../../config/curated-pairs";
import { GapSparkline } from "../../components/charts/GapSparkline";
import { ThemeControl } from "../../components/layout/ThemeControl";
import { useMarketRegistry } from "../../hooks/useMarketRegistry";
import { usePairHistory } from "../../hooks/usePairHistory";
import { useTitle } from "../../hooks/useTitle";
import { resolveMatchups, type MatchupView } from "../../systems/discovery";
import { tradePath } from "../../systems/market-registry";
import { summarizeGap } from "../../systems/pair-analytics";
import { signedPct } from "../../shared/format";

/**
 * `/` — what Outpace is, before the app. Loads none of the trading code (that arrives with the app routes), only the
 * public market list and price history for the live parts.
 */
export function LandingPage() {
  useTitle("");
  return (
    <div className="lp">
      <a className="skip" href="#main">Skip to content</a>
      <header className="lp-band lp-top">
        <div className="lp-frame lp-top-in">
          <Link className="lp-brand" to="/" aria-label="Outpace home"><Mark />Outpace</Link>
          <nav aria-label="On this page">
            <a href="#problem">The problem</a>
            <a href="#how">How it works</a>
            <a href="#why">Why a pair</a>
            <a href="#compare">How it's different</a>
            <a href="#not">What this is not</a>
          </nav>
          <div className="lp-top-actions">
            <ThemeControl />
            <Link className="lp-btn lp-btn-dark" to="/matchups">Open the app</Link>
          </div>
        </div>
      </header>

      <main id="main">
        <Band className="lp-hero-band">
          <div className="lp-hero">
            <HeroStory />
            <div className="lp-hero-text">
              <p className="lp-badge"><Mark /><span><b>Built for Solana's Perps and Prediction Markets hackathon</b>Trades live on Phoenix perps</span></p>
              <h1>Back one market against another.</h1>
              <p className="lp-lede">
                Pick two markets. Outpace buys the one you think will win and sells the one you think will lose, together, in one
                Solana transaction on Phoenix. You make money if your pick does better, whichever way the market moves.
              </p>
              <div className="lp-actions">
                <Link className="lp-btn lp-btn-dark lp-btn-lg" to="/matchups">Open the app</Link>
                <a className="lp-btn lp-btn-lg" href="#how">See how it works</a>
              </div>
            </div>
          </div>
          <LiveTable />
        </Band>

        <Band className="lp-stats-band">
          <dl className="lp-stats">
            <div><dt>2</dt><dd>orders in every matchup: one to buy, one to sell</dd></div>
            <div><dt>1</dt><dd>Solana transaction carries both of them</dd></div>
            <div><dt>0</dt><dd>half-filled pairs. Both sides fill in full, or nothing trades</dd></div>
            <div><dt>$125</dt><dd>most per side while Outpace is in beta</dd></div>
          </dl>
        </Band>

        <Band id="problem">
          <div className="lp-head lp-center">
            <p className="lp-kicker">The problem, told plainly</p>
            <h2>A matchup is two trades. <Fade>Most apps make you place them one at a time.</Fade></h2>
            <p className="lp-sub">
              To back NVIDIA against AMD you buy one and sell the other, for the same amount. Placed separately, there's a moment
              when only one side exists. If the second order misses, you're left with a plain bet on the whole market: the exact
              risk a matchup is meant to remove.
            </p>
          </div>
          <div className="lp-timeline" role="table" aria-label="Two orders placed separately, compared with Outpace">
            <div className="lp-tl-row lp-tl-head" role="row">
              <div role="columnheader" className="lp-tl-l"><small>An example</small><b>Two orders, placed yourself</b><span>Each order is signed and sent on its own.</span></div>
              <div role="columnheader" className="lp-tl-m" />
              <div role="columnheader" className="lp-tl-r"><small>The same trade</small><b>Outpace</b><span>Both orders, one transaction.</span></div>
            </div>
            <TimelineRow when="Order one"
              left={<><b>Buy NVDA. It fills.</b><p>You now hold one side of the matchup.</p><code>NVDA long, filled</code></>}
              right={<><b>Both orders are built together</b><p>Sized to the same dollar value, in a single transaction.</p><code>2 orders, 1 transaction</code></>} />
            <TimelineRow when="Seconds later"
              left={<><b>Sell AMD. The order misses.</b><p>AMD moved past your price limit while you were signing.</p><code>AMD short, rejected</code></>}
              right={<><b>Simulated before you sign</b><p>The whole transaction runs against Phoenix before your wallet opens.</p><code>simulation passed</code></>} />
            <TimelineRow when="The outcome"
              left={<><b>A bet on the whole market</b><p>If chips fall together, your NVDA long falls with them. There's nothing on the other side.</p></>}
              right={<><b>Both sides, or neither</b><p>Both orders fill in full at your limits, or nothing trades and you've only spent the network fee.</p></>} />
            <div className="lp-tl-row lp-tl-foot" role="row">
              <div role="cell" className="lp-tl-l"><strong>1 of 2</strong><span>sides filled. The hedge you wanted is gone.</span></div>
              <div role="cell" className="lp-tl-m" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg></div>
              <div role="cell" className="lp-tl-r"><strong className="lp-good">2 of 2</strong><span>or 0 of 2. Never one without the other.</span></div>
            </div>
          </div>
        </Band>

        <Band id="how">
          <div className="lp-how">
            <div className="lp-head">
              <p className="lp-kicker">How it works</p>
              <h2>Four steps for you. <Fade>One transaction underneath.</Fade></h2>
            </div>
            <ol className="lp-steps">
              <li><b>Say it as a sentence</b><p>"I think SOL will beat ETH." Start from a matchup, or pick any two of Phoenix's markets.</p></li>
              <li><b>See the gap</b><p>Both markets on one chart over a day, a week or a month, with the space between them shaded.</p></li>
              <li><b>Review the exact trade</b><p>Sizes, worst prices, fees and funding, before anything is signed.</p></li>
              <li><b>Sign once</b><p>Your wallet asks one time, for both orders. Later, close both sides together from Portfolio.</p></li>
            </ol>
            <figure className="lp-flow">
              <div className="lp-flow-ends">
                <div><small>Before</small><b>USDC collateral</b><span>in your Phoenix account</span></div>
                <div><small>After</small><b>SOL long, ETH short</b><span>$100 on each side</span></div>
              </div>
              <ol>
                <li><b>Simulate</b><span>The exact transaction runs against Phoenix. Nothing is signed yet.</span></li>
                <li><b>Sign</b><span>Your wallet asks once, for both orders.</span></li>
                <li><b>Settle</b><span>Both orders fill in full at your limits, or neither does.</span></li>
              </ol>
              <figcaption><span className="lp-chip">One transaction</span>All three happen together, or none of them do.</figcaption>
            </figure>
            <p className="lp-note">Orders are immediate-or-cancel and must fill in full. Closing uses reduce-only orders, again in one transaction. A signed trade is never sent twice, even if you reload mid-way.</p>
          </div>
        </Band>

        <Band id="why">
          <div className="lp-head lp-center">
            <p className="lp-kicker">Why a pair</p>
            <h2>You win on the gap, <Fade>not on the direction.</Fade></h2>
            <p className="lp-sub">$100 on each side, betting SOL beats ETH. Here's the same call when crypto falls and when it rises, before fees and funding.</p>
          </div>
          <div className="lp-cases">
            <Case title="Crypto falls" long={-8} short={-12} />
            <Case title="Crypto rises" long={12} short={8} />
          </div>
        </Band>

        <Band id="compare">
          <div className="lp-head">
            <p className="lp-kicker">How it's different</p>
            <h2>Two orders take the position. <Fade>Outpace takes both, or neither.</Fade></h2>
          </div>
          <div className="lp-table-wrap">
            <table className="lp-compare">
              <thead><tr><td /><th scope="col">Two separate orders<small>Any perps exchange</small></th><th scope="col" className="lp-us">Outpace<small>On Phoenix perps, Solana</small></th></tr></thead>
              <tbody>
                <tr><th scope="row">Signatures</th><td>Two</td><td className="lp-us">One</td></tr>
                <tr><th scope="row">If one side can't fill</th><td>You keep the side that did</td><td className="lp-us">Nothing trades</td></tr>
                <tr><th scope="row">Checked before you sign</th><td>Up to you</td><td className="lp-us">Simulated against Phoenix</td></tr>
                <tr><th scope="row">Sizing</th><td>You match the amounts</td><td className="lp-us">Matched to the same dollar value</td></tr>
                <tr><th scope="row">Closing</th><td>Two more orders</td><td className="lp-us">Both sides together, one signature</td></tr>
                <tr><th scope="row">Reload mid-trade</th><td>Depends on the app</td><td className="lp-us">Waits for the same transaction. Never sends it twice</td></tr>
              </tbody>
            </table>
          </div>
        </Band>

        <Band id="not">
          <div className="lp-faq">
            <div className="lp-head">
              <h2>What this <Fade>is not.</Fade></h2>
              <p className="lp-sub">Outpace is a hackathon prototype that trades real markets. Read this before you do.</p>
            </div>
            <div className="lp-qs">
              <Q q="Is Outpace audited?">No. It's a hackathon prototype, so keep amounts small. While it's in beta, each side is capped at $125.</Q>
              <Q q="Can I lose more than I expect?">Yes. These are leveraged perps. Each side can still be liquidated on its own, and the gap can move against you.</Q>
              <Q q="Does Outpace hold my money?">No. Your funds stay in your Phoenix account, and every trade needs your wallet's signature.</Q>
              <Q q="Is a matchup a recommendation?">No. Matchups are examples to explore, in editorial order. Past moves don't predict future ones.</Q>
              <Q q="Can I use it where I live?">Phoenix isn't available in the US or sanctioned countries. Check its terms before you trade.</Q>
            </div>
          </div>
        </Band>

        <Band className="lp-final-band">
          <div className="lp-final">
            <div>
              <h2>Got a view on two markets? <Fade>Make it one trade.</Fade></h2>
              <div className="lp-actions lp-actions-left">
                <Link className="lp-btn lp-btn-dark" to="/matchups">Open the app</Link>
                <Link className="lp-btn" to="/trade">Build your own matchup</Link>
              </div>
            </div>
            <FinalArt />
          </div>
        </Band>
      </main>

      <footer className="lp-band lp-footer">
        <div className="lp-frame lp-footer-in">
          <div className="lp-footer-about">
            <span className="lp-brand"><Mark />Outpace</span>
            <p>One-signature pair trades on Phoenix perps. A hackathon prototype: not audited, and nothing here is financial advice.</p>
          </div>
          <nav aria-label="App"><b>App</b><Link to="/matchups">Matchups</Link><Link to="/trade">Build a matchup</Link><Link to="/portfolio">Portfolio</Link><Link to="/how-it-works">How it works</Link></nav>
          <nav aria-label="Built on"><b>Built on</b><a href="https://phoenix.trade" target="_blank" rel="noreferrer">Phoenix</a><a href="https://solana.com" target="_blank" rel="noreferrer">Solana</a></nav>
        </div>
      </footer>
    </div>
  );
}

/** A full-width band with rules above and below, framed by the page's side rules. */
function Band({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return <section id={id} className={`lp-band ${className ?? ""}`}><div className="lp-frame">{children}</div></section>;
}

/** The end of a heading, fading to grey. */
const Fade = ({ children }: { children: ReactNode }) => <span className="lp-fade">{children}</span>;

const Mark = () => <svg className="lp-mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 22 13 13l5 4 9-10" /><path className="b" d="M5 26h22" /></svg>;

function TimelineRow({ when, left, right }: { when: string; left: ReactNode; right: ReactNode }) {
  return (
    <div className="lp-tl-row" role="row">
      <div role="cell" className="lp-tl-l">{left}</div>
      <div role="cell" className="lp-tl-m">{when}</div>
      <div role="cell" className="lp-tl-r">{right}</div>
    </div>
  );
}

function Q({ q, children }: { q: string; children: ReactNode }) {
  return <details className="lp-q"><summary>{q}<i aria-hidden="true" /></summary><p>{children}</p></details>;
}

/** The hero's floating cards: one SOL-over-ETH trade, told left to right, with today's real moves. Decorative; the text carries the message. */
function HeroStory() {
  const history = usePairHistory("SOL", "ETH", "1D");
  const points = history.status === "ready" ? history.points : null;
  const s = summarizeGap(points);
  return (
    <div className="lp-story" aria-hidden="true">
      {/* Drawn for the widest frame (1160 by 448); cards and lines only show at that width. */}
      <svg className="lp-story-lines" viewBox="0 0 1160 448">
        <path d="M200 110 C 270 130, 280 260, 236 300" />
        <path d="M950 70 C 880 80, 860 170, 883 205" /><path d="M930 256 C 920 300, 930 350, 962 360" />
      </svg>
      <div className="lp-float lp-f1">
        <p className="lp-f-head"><i className="lp-sw lp-sw-long" />SOL<small>You buy</small></p>
        <b>{s ? signedPct(s.longReturnPct) : "…"}</b><span>today</span>
        <MiniLine points={points} k="longReturnPct" cls="long" />
      </div>
      <div className="lp-float lp-f2">
        <p className="lp-f-head"><i className="lp-sw lp-sw-short" />ETH<small>You sell</small></p>
        <b>{s ? signedPct(s.shortReturnPct) : "…"}</b><span>today</span>
        <MiniLine points={points} k="shortReturnPct" cls="short" />
      </div>
      <div className="lp-float lp-f3">
        <p className="lp-f-head"><Check />Review</p>
        <span>Simulated against Phoenix</span><span>$100 each side, 0.5% price limit</span>
      </div>
      <div className="lp-float lp-f4">
        <p className="lp-f-head"><i className="lp-sw lp-sw-dark" />Sign</p>
        <span>1 signature, 2 orders</span><i className="lp-bar"><i /></i>
      </div>
      <div className="lp-float lp-f5">
        <p className="lp-f-head"><Check />Pair opened</p>
        <span>SOL over ETH</span><span className="lp-open">Both sides filled</span>
      </div>
    </div>
  );
}

const Check = () => <svg className="lp-check" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" /><path d="m5 8.2 2 2 4-4.4" /></svg>;

function MiniLine({ points, k, cls }: { points: { longReturnPct: number; shortReturnPct: number }[] | null; k: "longReturnPct" | "shortReturnPct"; cls: string }) {
  if (!points || points.length < 2) return <svg className="lp-mini" viewBox="0 0 160 36" />;
  const v = points.map((p) => p[k]), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const d = v.map((y, i) => `${i ? "L" : "M"}${((i / (v.length - 1)) * 160).toFixed(1)},${(33 - ((y - lo) / span) * 30).toFixed(1)}`).join("");
  return <svg className="lp-mini" viewBox="0 0 160 36" preserveAspectRatio="none"><path className={`lp-mini-${cls}`} d={d} vectorEffect="non-scaling-stroke" /></svg>;
}

/** Roster-style live table: every tradable curated matchup with its last 24 hours. */
function LiveTable() {
  const { indexes, error } = useMarketRegistry();
  const rows = useMemo(() => indexes
    ? resolveMatchups(CURATED_PAIRS, indexes).flatMap((g) => g.matchups).filter((m): m is Extract<MatchupView, { available: true }> => m.available)
    : null, [indexes]);
  if (error && !indexes) return null; // the page stands on its own without live data
  return (
    <div className="lp-live">
      <div className="lp-live-head">
        <div><h2 className="lp-h3">Live matchups on Phoenix</h2><p>{rows ? `${rows.length} matchups` : "Loading"}, last 24 hours of Phoenix mark prices. Pick one to trade it.</p></div>
        <Link className="lp-btn" to="/matchups">All matchups</Link>
      </div>
      <div className="lp-table-wrap">
        <table className="lp-markets">
          <thead><tr><th scope="col">Matchup</th><th scope="col">You buy</th><th scope="col">You sell</th><th scope="col">Gap</th><th scope="col" className="lp-col-chart">Last 24 hours</th><td /></tr></thead>
          <tbody>
            {rows ? rows.map((m) => <LiveRow key={m.pair.id} view={m} />)
              : Array.from({ length: 5 }, (_, i) => <tr key={i} className="lp-row-skel"><td colSpan={6}><i /></td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LiveRow({ view }: { view: Extract<MatchupView, { available: true }> }) {
  const navigate = useNavigate();
  const { pair, long, short } = view;
  const history = usePairHistory(pair.longSymbol, pair.shortSymbol, "1D");
  const s = history.status === "ready" ? summarizeGap(history.points) : null;
  const to = tradePath(pair.longSymbol, pair.shortSymbol);
  const gap = s?.gapPercentagePoints;
  return (
    <tr onClick={() => navigate(to)}>
      <th scope="row"><Link to={to} onClick={(e) => e.stopPropagation()}>{pair.title}</Link><small>{pair.longSymbol} will beat {pair.shortSymbol}</small></th>
      <td><span className="lp-sym"><i className="lp-sw lp-sw-long" />{pair.longSymbol}</span><small>{s ? signedPct(s.longReturnPct) : long.displayName}</small></td>
      <td><span className="lp-sym"><i className="lp-sw lp-sw-short" />{pair.shortSymbol}</span><small>{s ? signedPct(s.shortReturnPct) : short.displayName}</small></td>
      <td className="lp-num">{gap === undefined ? <span className="lp-dim">{history.status === "loading" ? "…" : "n/a"}</span>
        : <><b className={gap >= 0 ? "lp-ahead" : "lp-behind"}>{signedPct(gap).replace("%", "")}</b><small>points</small></>}</td>
      <td className="lp-col-chart">{history.status === "ready" && history.points ? <GapSparkline points={history.points} width={180} height={36} /> : <i className="lp-spark-skel" />}</td>
      <td className="lp-go" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg></td>
    </tr>
  );
}

const money = (x: number) => `${x < 0 ? "−" : "+"}$${Math.abs(x)}`;

/** One scenario of the worked example, with a drawn chart of both markets. Illustrative numbers. */
function Case({ title, long, short }: { title: string; long: number; short: number }) {
  const net = long - short;
  // Five-step paths from 0 to the final move, slightly uneven so they read as prices.
  const path = (end: number, wobble: number[]) => [0, ...wobble.map((w, i) => (end * (i + 1)) / 5 + w), end];
  const a = path(long, [0.8, -0.6, 1.1, -0.4]), b = path(short, [-0.5, 0.9, -0.8, 0.6]);
  const lo = Math.min(...a, ...b, 0) - 1, hi = Math.max(...a, ...b, 0) + 1;
  const X = (i: number) => 8 + (i / 5) * 206, Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * 104;
  const d = (v: number[]) => v.map((y, i) => `${i ? "L" : "M"}${X(i)},${Y(y).toFixed(1)}`).join("");
  return (
    <div className="lp-case">
      <div className="lp-case-chart">
        <svg viewBox="0 0 280 120" aria-hidden="true">
          <line className="lp-zero" x1="8" x2="214" y1={Y(0)} y2={Y(0)} />
          <path className="lp-gap" d={`${d(a)}L${[...b].reverse().map((y, i) => `${X(5 - i)},${Y(y).toFixed(1)}`).join("L")}Z`} />
          <path className="lp-mini-short" d={d(b)} /><path className="lp-mini-long" d={d(a)} />
          {/* End labels beside the lines, nudged apart */}
          <text x="222" y={Y(long)} dy={long > short ? "-0.1em" : "0.8em"}>SOL {long > 0 ? "+" : "−"}{Math.abs(long)}%</text>
          <text x="222" y={Y(short)} dy={long > short ? "0.8em" : "-0.1em"}>ETH {short > 0 ? "+" : "−"}{Math.abs(short)}%</text>
        </svg>
      </div>
      <h3>{title}</h3>
      <dl>
        <div><dt>Bought $100 of SOL</dt><dd>{money(long)}</dd></div>
        <div><dt>Sold $100 of ETH</dt><dd>{money(-short)}</dd></div>
        <div className="lp-net"><dt>SOL beat ETH by {Math.abs(net)} points</dt><dd className="lp-good">{money(net)}</dd></div>
      </dl>
    </div>
  );
}

/** Closing illustration: two markets leaving a common start, the gap between them shaded, on a construction grid. */
function FinalArt() {
  return (
    <svg className="lp-final-art" viewBox="0 0 360 240" aria-hidden="true">
      <g className="lp-art-grid">
        {[40, 100, 160, 220].map((y) => <line key={y} x1="0" x2="360" y1={y} y2={y} />)}
        {[60, 180, 300].map((x) => <line key={x} x1={x} x2={x} y1="0" y2="240" />)}
        <circle cx="60" cy="160" r="52" /><circle cx="300" cy="100" r="80" />
      </g>
      <path className="lp-art-gap" d="M60 160 C 140 150, 200 90, 300 40 L 300 190 C 200 175, 140 168, 60 160 Z" />
      <path className="lp-mini-long" d="M60 160 C 140 150, 200 90, 300 40" />
      <path className="lp-mini-short" d="M60 160 C 140 168, 200 175, 300 190" />
      <circle className="lp-art-dot" cx="60" cy="160" r="4" /><circle className="lp-art-dot long" cx="300" cy="40" r="4" /><circle className="lp-art-dot short" cx="300" cy="190" r="4" />
    </svg>
  );
}
