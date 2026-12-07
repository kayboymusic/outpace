import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from "react";
import { Link, useNavigate } from "react-router";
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
import { MarketLogo, MarketPair } from "../../components/ui/MarketLogo";
import { isDemoPair } from "../../systems/demo";

const SECTIONS = [["problem", "The problem"], ["how", "How it works"], ["why", "Why a pair"], ["compare", "How it's different"], ["not", "What this is not"]] as const;
const HEADLINE = "Back one market against another.";
const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Stagger index for reveal-on-scroll. */
const d = (i: number) => ({ "--d": i }) as CSSProperties;

/**
 * `/` — what Outpace is, before the app. Loads none of the trading code (that arrives with the app routes), only the
 * public market list and price history for the live parts.
 */
export function LandingPage() {
  useTitle("");
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);
  const active = useActiveSection(SECTIONS.map(([id]) => id));
  const scrolled = useScrolled();
  return (
    <div className="lp" ref={root}>
      <a className="skip" href="#main">Skip to content</a>
      <header className={`lp-band lp-top${scrolled ? " is-scrolled" : ""}`}>
        <div className="lp-frame lp-top-in">
          <Link className="lp-brand" to="/" aria-label="Outpace home"><Mark />Outpace</Link>
          <nav aria-label="On this page">
            {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className={active === id ? "is-active" : undefined} aria-current={active === id ? "location" : undefined}>{label}</a>)}
          </nav>
          <div className="lp-top-actions">
            <ThemeControl />
            <Link className="lp-btn lp-btn-primary" to="/matchups">Open the app</Link>
          </div>
        </div>
      </header>

      <main id="main">
        <Band className="lp-hero-band">
          <Hero />
          <LiveTable />
        </Band>

        <Band className="lp-stats-band">
          <dl className="lp-stats">
            <div data-reveal style={d(0)}><dt><CountUp to={2} /></dt><dd>orders in every matchup: one to buy, one to sell</dd></div>
            <div data-reveal style={d(1)}><dt><CountUp to={1} /></dt><dd>Solana transaction carries both of them</dd></div>
            <div data-reveal style={d(2)}><dt>0</dt><dd>half-filled pairs. Both sides fill in full, or nothing trades</dd></div>
            <div data-reveal style={d(3)}><dt><CountUp to={125} prefix="$" /></dt><dd>most per side while Outpace is in beta</dd></div>
          </dl>
        </Band>

        <Band id="problem">
          <div className="lp-head lp-center" data-reveal>
            <p className="lp-kicker">The problem, told plainly</p>
            <h2>A matchup is two trades. <Fade>Most apps make you place them one at a time.</Fade></h2>
            <p className="lp-sub">
              To back NVIDIA against AMD you buy one and sell the other, for the same amount. Placed separately, there's a moment
              when only one side exists. If the second order misses, you're left with a plain bet on the whole market: the exact
              risk a matchup is meant to remove.
            </p>
          </div>
          <div className="lp-timeline" role="table" aria-label="Two orders placed separately, compared with Outpace">
            <div className="lp-tl-row lp-tl-head" role="row" data-reveal>
              <div role="columnheader" className="lp-tl-l"><small>An example</small><b>Two orders, placed yourself</b><span>Each order is signed and sent on its own.</span></div>
              <div role="columnheader" className="lp-tl-m" />
              <div role="columnheader" className="lp-tl-r"><small>The same trade</small><b>Outpace</b><span>Both orders, one transaction.</span></div>
            </div>
            <TimelineRow i={1} when="Order one"
              left={<><b>Buy NVDA. It fills.</b><p>You now hold one side of the matchup.</p><code>NVDA long, filled</code></>}
              right={<><b>Both orders are built together</b><p>Sized to the same dollar value, in a single transaction.</p><code>2 orders, 1 transaction</code></>} />
            <TimelineRow i={2} when="Seconds later"
              left={<><b>Sell AMD. The order misses.</b><p>AMD moved past your price limit while you were signing.</p><code className="lp-code-bad">AMD short, rejected</code></>}
              right={<><b>Simulated before you sign</b><p>The whole transaction runs against Phoenix before your wallet opens.</p><code className="lp-code-good">simulation passed</code></>} />
            <TimelineRow i={3} when="The outcome"
              left={<><b>A bet on the whole market</b><p>If chips fall together, your NVDA long falls with them. There's nothing on the other side.</p></>}
              right={<><b>Both sides, or neither</b><p>Both orders fill in full at your limits, or nothing trades and you've only spent the network fee.</p></>} />
            <div className="lp-tl-row lp-tl-foot" role="row" data-reveal style={d(4)}>
              <div role="cell" className="lp-tl-l"><strong>1 of 2</strong><span>sides filled. The hedge you wanted is gone.</span></div>
              <div role="cell" className="lp-tl-m" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg></div>
              <div role="cell" className="lp-tl-r"><strong className="lp-good">2 of 2</strong><span>or 0 of 2. Never one without the other.</span></div>
            </div>
          </div>
        </Band>

        <Band id="how">
          <div className="lp-how">
            <div className="lp-head" data-reveal>
              <p className="lp-kicker">How it works</p>
              <h2>Four steps for you. <Fade>One transaction underneath.</Fade></h2>
            </div>
            <ol className="lp-steps">
              <li data-reveal style={d(0)}><b>Say it as a sentence</b><p>"I think SOL will beat ETH." Start from a matchup, or pick any two of Phoenix's markets.</p></li>
              <li data-reveal style={d(1)}><b>See the gap</b><p>Both markets on one chart over a day, a week or a month, with the space between them shaded.</p></li>
              <li data-reveal style={d(2)}><b>Review the exact trade</b><p>Sizes, worst prices, fees and funding, before anything is signed.</p></li>
              <li data-reveal style={d(3)}><b>Sign once</b><p>Your wallet asks one time, for both orders. Later, close both sides together from Portfolio.</p></li>
            </ol>
            <FlowCard />
            <p className="lp-note" data-reveal>Orders are immediate-or-cancel and must fill in full. Closing uses reduce-only orders, again in one transaction. A signed trade is never sent twice, even if you reload mid-way.</p>
          </div>
        </Band>

        <Band id="why">
          <div className="lp-head lp-center" data-reveal>
            <p className="lp-kicker">Why a pair</p>
            <h2>You win on the gap, <Fade>not on the direction.</Fade></h2>
            <p className="lp-sub">$100 on each side, betting SOL beats ETH. Move the whole market up or down: the result only changes when the gap does. Before fees and funding.</p>
          </div>
          <PairDemo />
        </Band>

        <Band id="compare">
          <div className="lp-head" data-reveal>
            <p className="lp-kicker">How it's different</p>
            <h2>Two orders take the position. <Fade>Outpace takes both, or neither.</Fade></h2>
          </div>
          <div className="lp-table-wrap" data-reveal>
            <table className="lp-compare">
              <thead><tr><td /><th scope="col">Two separate orders<small>Any perps exchange</small></th><th scope="col" className="lp-us">Outpace<small>On Phoenix perps, Solana</small></th></tr></thead>
              <tbody>
                {[["Signatures", "Two", "One"], ["If one side can't fill", "You keep the side that did", "Nothing trades"],
                  ["Checked before you sign", "Up to you", "Simulated against Phoenix"], ["Sizing", "You match the amounts", "Matched to the same dollar value"],
                  ["Closing", "Two more orders", "Both sides together, one signature"], ["Reload mid-trade", "Depends on the app", "Waits for the same transaction. Never sends it twice"]]
                  .map(([k, them, us]) => <tr key={k}><th scope="row">{k}</th><td>{them}</td><td className="lp-us"><Check />{us}</td></tr>)}
              </tbody>
            </table>
          </div>
        </Band>

        <Band id="not">
          <div className="lp-faq">
            <div className="lp-head" data-reveal>
              <h2>What this <Fade>is not.</Fade></h2>
              <p className="lp-sub">Outpace is a hackathon prototype that trades real markets. Read this before you do.</p>
            </div>
            <div className="lp-qs">
              <Q i={0} q="Is Outpace audited?">No. It's a hackathon prototype, so keep amounts small. While it's in beta, each side is capped at $125.</Q>
              <Q i={1} q="Can I lose more than I expect?">Yes. These are leveraged perps. Each side can still be liquidated on its own, and the gap can move against you.</Q>
              <Q i={2} q="Does Outpace hold my money?">No. Your funds stay in your Phoenix account, and every trade needs your wallet's signature.</Q>
              <Q i={3} q="Is a matchup a recommendation?">No. Matchups are examples to explore, in editorial order. Past moves don't predict future ones.</Q>
              <Q i={4} q="Can I use it where I live?">Phoenix isn't available in the US or sanctioned countries. Check its terms before you trade.</Q>
            </div>
          </div>
        </Band>

        <Band className="lp-final-band">
          <div className="lp-final">
            <div data-reveal>
              <h2>Got a view on two markets? <Fade>Make it one trade.</Fade></h2>
              <div className="lp-actions lp-actions-left">
                <Link className="lp-btn lp-btn-primary lp-btn-lg" to="/matchups">Open the app<Arrow /></Link>
                <Link className="lp-btn lp-btn-lg" to="/trade">Build your own matchup</Link>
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

/* ---------- motion hooks ---------- */

/**
 * Marks every `[data-reveal]` under `root` with `data-shown` the first time it scrolls into view, including ones rendered
 * later. An attribute React doesn't manage, so re-renders that change an element's className can't undo it.
 */
function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (reducedMotion() || typeof IntersectionObserver === "undefined") { el.classList.add("lp-still"); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.setAttribute("data-shown", ""); io.unobserve(e.target); }
    }), { rootMargin: "0px 0px -8% 0px" });
    const observe = () => el.querySelectorAll("[data-reveal]:not([data-shown])").forEach((n) => io.observe(n));
    observe();
    const mo = new MutationObserver(observe);
    mo.observe(el, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [root]);
}

/** The section in the middle of the viewport, for the header's "you are here" underline. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)), { rootMargin: "-45% 0px -50% 0px" });
    ids.forEach((id) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the section list is constant
  return active;
}

function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return scrolled;
}

/** Counts up from 0 the first time it's seen. Renders the final value first, so it's correct without motion. */
function CountUp({ to, prefix = "" }: { to: number; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === "undefined") return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / 1000);
        el.textContent = prefix + Math.round(to * (1 - (1 - p) ** 3));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to, prefix]);
  return <span ref={ref}>{prefix}{to}</span>;
}

/* ---------- pieces ---------- */

/** A full-width band with rules above and below, framed by the page's side rules. */
function Band({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return <section id={id} className={`lp-band ${className ?? ""}`}><div className="lp-frame">{children}</div></section>;
}

/** The end of a heading, fading to grey. */
const Fade = ({ children }: { children: ReactNode }) => <span className="lp-fade">{children}</span>;
const Mark = () => <svg className="lp-mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 22 13 13l5 4 9-10" /><path className="b" d="M5 26h22" /></svg>;
const Arrow = () => <svg className="lp-arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9.5M8.5 4l4 4-4 4" /></svg>;
const Check = () => <svg className="lp-check" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" /><path d="m5 8.2 2 2 4-4.4" /></svg>;

function TimelineRow({ i, when, left, right }: { i: number; when: string; left: ReactNode; right: ReactNode }) {
  return (
    <div className="lp-tl-row" role="row" data-reveal style={d(i)}>
      <div role="cell" className="lp-tl-l">{left}</div>
      <div role="cell" className="lp-tl-m">{when}</div>
      <div role="cell" className="lp-tl-r">{right}</div>
    </div>
  );
}

function Q({ i, q, children }: { i: number; q: string; children: ReactNode }) {
  return <details className="lp-q" data-reveal style={d(i)}><summary>{q}<i aria-hidden="true" /></summary><p>{children}</p></details>;
}

/** Centred headline with the trade told in floating cards around it. A glow and the cards follow the mouse. */
function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    el.style.setProperty("--px", (x - 0.5).toFixed(3));
    el.style.setProperty("--py", (y - 0.5).toFixed(3));
  };
  const leave = () => { ref.current?.style.setProperty("--px", "0"); ref.current?.style.setProperty("--py", "0"); };
  return (
    <div className="lp-hero" ref={ref} onPointerMove={move} onPointerLeave={leave}>
      <HeroStory />
      <div className="lp-hero-text">
        <p className="lp-badge"><Mark /><span><b>Built for Solana's Perps and Prediction Markets hackathon</b>Trades live on Phoenix perps</span></p>
        <h1 aria-label={HEADLINE}>
          {HEADLINE.split(" ").map((w, i) => <span key={i}>{i > 0 && " "}<span className="lp-word" style={{ "--i": i } as CSSProperties} aria-hidden="true">{w}</span></span>)}
        </h1>
        <p className="lp-lede">
          Pick two markets. Outpace buys the one you think will win and sells the one you think will lose, together, in one
          Solana transaction on Phoenix. You make money if your pick does better, whichever way the market moves.
        </p>
        <div className="lp-actions">
          <Link className="lp-btn lp-btn-primary lp-btn-lg" to="/matchups">Open the app<Arrow /></Link>
          <a className="lp-btn lp-btn-lg" href="#how">See how it works</a>
        </div>
        <p className="lp-try"><Link to="/trade/NVDA/AMD">Or try a demo trade: NVIDIA vs AMD</Link>, with a sample account. Nothing is signed or sent.</p>
      </div>
    </div>
  );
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
        <path pathLength={1} d="M200 110 C 270 130, 280 260, 236 300" />
        <path pathLength={1} d="M950 70 C 880 80, 860 170, 883 205" /><path pathLength={1} d="M930 256 C 920 300, 930 350, 962 360" />
      </svg>
      <div className="lp-float lp-f1" style={{ "--depth": 28 } as CSSProperties}>
        <p className="lp-f-head"><MarketLogo symbol="SOL" tone="long" size={22} />SOL<small>You buy</small></p>
        <b>{s ? signedPct(s.longReturnPct) : "…"}</b><span>today</span>
        <MiniLine points={points} k="longReturnPct" cls="long" />
      </div>
      <div className="lp-float lp-f2" style={{ "--depth": -20 } as CSSProperties}>
        <p className="lp-f-head"><MarketLogo symbol="ETH" tone="short" size={22} />ETH<small>You sell</small></p>
        <b>{s ? signedPct(s.shortReturnPct) : "…"}</b><span>today</span>
        <MiniLine points={points} k="shortReturnPct" cls="short" />
      </div>
      <div className="lp-float lp-f3" style={{ "--depth": -26 } as CSSProperties}>
        <p className="lp-f-head"><Check />Review</p>
        <span>Simulated against Phoenix</span><span>$100 each side, 0.5% price limit</span>
      </div>
      <div className="lp-float lp-f4" style={{ "--depth": 18 } as CSSProperties}>
        <p className="lp-f-head"><i className="lp-sw lp-sw-accent" />Sign</p>
        <span>1 signature, 2 orders</span><i className="lp-bar"><i /></i>
      </div>
      <div className="lp-float lp-f5" style={{ "--depth": 32 } as CSSProperties}>
        <p className="lp-f-head"><Check />Pair opened</p>
        <span>SOL over ETH</span><span className="lp-open">Both sides filled</span>
      </div>
    </div>
  );
}

function MiniLine({ points, k, cls }: { points: { longReturnPct: number; shortReturnPct: number }[] | null; k: "longReturnPct" | "shortReturnPct"; cls: string }) {
  if (!points || points.length < 2) return <svg className="lp-mini" viewBox="0 0 160 36" />;
  const v = points.map((p) => p[k]), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const path = v.map((y, i) => `${i ? "L" : "M"}${((i / (v.length - 1)) * 160).toFixed(1)},${(33 - ((y - lo) / span) * 30).toFixed(1)}`).join("");
  return <svg className="lp-mini" viewBox="0 0 160 36" preserveAspectRatio="none"><path className={`lp-mini-${cls} lp-draw`} pathLength={1} d={path} vectorEffect="non-scaling-stroke" /></svg>;
}

/** Roster-style live table: every tradable curated matchup with its last 24 hours. */
function LiveTable() {
  const { indexes, error } = useMarketRegistry();
  const rows = useMemo(() => indexes
    ? resolveMatchups(CURATED_PAIRS, indexes).flatMap((g) => g.matchups).filter((m): m is Extract<MatchupView, { available: true }> => m.available)
    : null, [indexes]);
  if (error && !indexes) return null; // the page stands on its own without live data
  return (
    <div className="lp-live" data-reveal>
      <div className="lp-live-head">
        <div><h2 className="lp-h3"><i className="lp-dot" aria-hidden="true" />Live matchups on Phoenix</h2><p>{rows ? `${rows.length} matchups` : "Loading"}, last 24 hours of Phoenix mark prices. Pick one to trade it.</p></div>
        <Link className="lp-btn" to="/matchups">All matchups</Link>
      </div>
      <div className="lp-table-wrap">
        <table className="lp-markets">
          <thead><tr><th scope="col">Matchup</th><th scope="col">You buy</th><th scope="col">You sell</th><th scope="col">Gap</th><th scope="col" className="lp-col-chart">Last 24 hours</th><td /></tr></thead>
          <tbody>
            {rows ? rows.map((m, i) => <LiveRow key={m.pair.id} view={m} i={i} />)
              : Array.from({ length: 5 }, (_, i) => <tr key={i} className="lp-row-skel"><td colSpan={6}><i /></td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LiveRow({ view, i }: { view: Extract<MatchupView, { available: true }>; i: number }) {
  const navigate = useNavigate();
  const { pair, long, short } = view;
  const history = usePairHistory(pair.longSymbol, pair.shortSymbol, "1D");
  const s = history.status === "ready" ? summarizeGap(history.points) : null;
  const to = tradePath(pair.longSymbol, pair.shortSymbol);
  const gap = s?.gapPercentagePoints;
  return (
    <tr onClick={() => navigate(to)} data-reveal style={d(i)}>
      <th scope="row"><span className="lp-match"><MarketPair long={pair.longSymbol} short={pair.shortSymbol} size={30} /><span><Link to={to} onClick={(e) => e.stopPropagation()}>{pair.title}</Link>{isDemoPair(pair.longSymbol, pair.shortSymbol) && <span className="demo-chip lp-demo-chip">Demo</span>}<small>{pair.longSymbol} will beat {pair.shortSymbol}</small></span></span></th>
      <td><span className="lp-sym"><MarketLogo symbol={pair.longSymbol} tone="long" />{pair.longSymbol}</span><small>{s ? signedPct(s.longReturnPct) : long.displayName}</small></td>
      <td><span className="lp-sym"><MarketLogo symbol={pair.shortSymbol} tone="short" />{pair.shortSymbol}</span><small>{s ? signedPct(s.shortReturnPct) : short.displayName}</small></td>
      <td className="lp-num">{gap === undefined ? <span className="lp-dim">{history.status === "loading" ? "…" : "n/a"}</span>
        : <><b className={gap >= 0 ? "lp-ahead" : "lp-behind"}>{signedPct(gap).replace("%", "")}</b><small>points</small></>}</td>
      <td className="lp-col-chart">{history.status === "ready" && history.points ? <GapSparkline points={history.points} width={180} height={36} /> : <i className="lp-spark-skel" />}</td>
      <td className="lp-go" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg></td>
    </tr>
  );
}

/** The transaction card plays itself while on screen: simulate, sign, settle, done, then again. */
function FlowCard() {
  const ref = useRef<HTMLElement>(null);
  const [step, setStep] = useState(3); // everything done: the still state, and what reduced motion keeps
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === "undefined") return;
    let timer: number | undefined;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && timer === undefined) {
        let s = 0;
        setStep(0);
        timer = window.setInterval(() => { s = (s + 1) % 6; setStep(Math.min(s, 3)); }, 1100);
      } else if (!e.isIntersecting && timer !== undefined) { clearInterval(timer); timer = undefined; setStep(3); }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => { io.disconnect(); clearInterval(timer); };
  }, []);
  const steps = [["Simulate", "The exact transaction runs against Phoenix. Nothing is signed yet."], ["Sign", "Your wallet asks once, for both orders."], ["Settle", "Both orders fill in full at your limits, or neither does."]];
  return (
    <figure className={`lp-flow${step >= 3 ? " is-done" : ""}`} ref={ref} data-reveal style={{ ...d(2), "--progress": Math.min(step, 2) / 2 } as CSSProperties}>
      <div className="lp-flow-ends">
        <div><small>Before</small><b>USDC collateral</b><span>in your Phoenix account</span></div>
        <div className="lp-flow-after"><small>After</small><b>SOL long, ETH short</b><span>$100 on each side</span></div>
      </div>
      <ol>
        {steps.map(([t, x], i) => <li key={t} className={i < step ? "is-past" : i === step ? "is-now" : undefined}><b>{t}</b><span>{x}</span></li>)}
      </ol>
      <figcaption><span className="lp-chip">One transaction</span>All three happen together, or none of them do.</figcaption>
    </figure>
  );
}

const money = (x: number) => `${x < -0.004 ? "−" : "+"}$${Math.abs(x).toFixed(Number.isInteger(x) ? 0 : 2)}`;
const pctText = (x: number) => `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(Number.isInteger(x) ? 0 : 1)}%`;

/** Why a pair, hands on: move the whole market and the gap; the result follows the gap only. Illustrative numbers. */
function PairDemo() {
  const [market, setMarket] = useState(-10);
  const [gap, setGap] = useState(4);
  const sol = market + gap / 2, eth = market - gap / 2, net = gap; // $100 a side: $1 per point
  const lo = -26, hi = 26;
  const X = (i: number) => 12 + (i / 6) * 330, Y = (v: number) => 10 + (1 - (v - lo) / (hi - lo)) * 180;
  // The same gentle wobble every time, scaled toward each end, so the lines read as prices and morph smoothly.
  const wob = [0, 0.6, -0.5, 0.8, -0.3, 0.4, 0];
  const at = (end: number, sign: number, i: number) => `${X(i).toFixed(1)},${Y((end * i) / 6 + sign * wob[i] * 2).toFixed(1)}`;
  const line = (end: number, sign: number) => wob.map((_, i) => `${i ? "L" : "M"}${at(end, sign, i)}`).join("");
  const presets: [string, number, number][] = [["Crypto falls 10%", -10, 4], ["Crypto rises 10%", 10, 4], ["ETH wins instead", 2, -4]];
  return (
    <div className="lp-demo" data-reveal>
      <div className="lp-demo-chart">
        <svg viewBox="0 0 420 200" role="img" aria-label={`SOL ${pctText(sol)}, ETH ${pctText(eth)}. Result ${money(net)}.`}>
          <line className="lp-zero" x1="12" x2="342" y1={Y(0)} y2={Y(0)} />
          <text className="lp-axis" x="12" y={Y(0) - 6}>Start</text>
          <path className="lp-morph" d={`${line(sol, 1)}L${[6, 5, 4, 3, 2, 1, 0].map((i) => at(eth, -1, i)).join("L")}Z`}
            style={{ fill: net >= 0 ? "var(--good-wash)" : "var(--bad-wash)" }} />
          <path className="lp-mini-short lp-morph" d={line(eth, -1)} />
          <path className="lp-mini-long lp-morph" d={line(sol, 1)} />
          <g className="lp-morph" style={{ transform: `translateY(${Y(sol) + (sol >= eth ? -4 : 12)}px)` }}><text x="350" y="0">SOL {pctText(sol)}</text></g>
          <g className="lp-morph" style={{ transform: `translateY(${Y(eth) + (sol >= eth ? 12 : -4)}px)` }}><text x="350" y="0">ETH {pctText(eth)}</text></g>
        </svg>
      </div>
      <div className="lp-demo-side">
        <label className="lp-slider">
          <span>Whole market moves<output>{pctText(market)}</output></span>
          <input type="range" min={-20} max={20} step={1} value={market} onChange={(e) => setMarket(+e.target.value)} />
        </label>
        <label className="lp-slider">
          <span>SOL beats ETH by<output>{gap > 0 ? "+" : gap < 0 ? "−" : ""}{Math.abs(gap)} points</output></span>
          <input type="range" min={-8} max={8} step={1} value={gap} onChange={(e) => setGap(+e.target.value)} />
        </label>
        <div className="lp-presets" role="group" aria-label="Examples">
          {presets.map(([label, m, g]) => <button key={label} type="button" aria-pressed={market === m && gap === g} onClick={() => { setMarket(m); setGap(g); }}>{label}</button>)}
        </div>
        <dl>
          <div><dt><MarketLogo symbol="SOL" tone="long" />Bought $100 of SOL</dt><dd>{money(sol)}</dd></div>
          <div><dt><MarketLogo symbol="ETH" tone="short" />Sold $100 of ETH</dt><dd>{money(-eth)}</dd></div>
          <div className="lp-net"><dt>Your result</dt><dd className={net >= 0 ? "lp-good" : "lp-bad"} key={net}>{money(net)}</dd></div>
        </dl>
        <p className="lp-demo-note" aria-live="polite">{net === 0 ? "Level: the market moved, the pair didn't." : net > 0
          ? `The market moved ${pctText(market)}, but you made ${money(net)}: SOL's lead over ETH.`
          : `ETH beat SOL, so the pair lost ${money(-net).slice(1)}, whichever way the market went.`}</p>
      </div>
    </div>
  );
}

/** Closing illustration: two markets leaving a common start, the gap between them shaded, on a construction grid. Draws itself in. */
function FinalArt() {
  return (
    <svg className="lp-final-art" viewBox="0 0 360 240" aria-hidden="true" data-reveal>
      <g className="lp-art-grid">
        {[40, 100, 160, 220].map((y) => <line key={y} x1="0" x2="360" y1={y} y2={y} />)}
        {[60, 180, 300].map((x) => <line key={x} x1={x} x2={x} y1="0" y2="240" />)}
        <circle cx="60" cy="160" r="52" /><circle cx="300" cy="100" r="80" />
      </g>
      <path className="lp-art-gap" d="M60 160 C 140 150, 200 90, 300 40 L 300 190 C 200 175, 140 168, 60 160 Z" />
      <path className="lp-mini-long lp-draw" pathLength={1} d="M60 160 C 140 150, 200 90, 300 40" />
      <path className="lp-mini-short lp-draw" pathLength={1} d="M60 160 C 140 168, 200 175, 300 190" />
      <circle className="lp-art-dot" cx="60" cy="160" r="4" /><circle className="lp-art-dot long" cx="300" cy="40" r="4" /><circle className="lp-art-dot short" cx="300" cy="190" r="4" />
    </svg>
  );
}
