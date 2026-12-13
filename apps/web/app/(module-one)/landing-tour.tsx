"use client";

/**
 * Phase 2 — feature tour (plan v1.0 §5/§8, hole.money pattern):
 * scroll-snapped deck, one full-viewport story per capability, left-rail
 * progress ticks + thin top progress bar. Each slide holds a looping
 * in-frame demo with a Replay button. All amounts come from the guest
 * fixtures passed in as props — the AI demo's grocery figures are the
 * real current-month totals, and the goal gauges are the real saved /
 * target pairs. The one exception is the typed demo sentence the plan
 * itself scripts ("Paid ₹2,400 electricity bill"), labelled as a demo.
 *
 * Fix 11 — free-flowing demos (Vivek, 1 Dec: the slides felt too
 * empty): every demo frame now carries real derived content instead
 * of blank space — the Add demo shows the newest recorded
 * transactions, Bills shows all six demo bills, Goals shows a mini
 * progress bar per goal plus the saved/total across goals, Portfolio
 * shows the per-holding gain and the largest holding, Screener shows
 * the real shortlist (guestTourScreener() applies the chips to the
 * demo fundamentals — the old rows were wrong: RELIANCE and TCS both
 * fail P/E < 25) plus why the rest missed, and AI shows the grocery
 * breakdown behind its answer. The composition loosens the rigid
 * grid: staggered list rows, varied element sizes, a faint doodle
 * layer behind each frame, and staggered flow-in entrances on the
 * looped beats. Under prefers-reduced-motion every demo renders its
 * static final state (useLoop returns the last step, no timers).
 */
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Money } from "../../lib/money";
import { useReducedMotion } from "../../lib/reduced-motion";
import DoodlePattern from "./landing-doodle";
import styles from "./landing.module.css";

export type TourGoal = { name: string; saved: number; target: number };
export type TourHolding = {
  symbol: string;
  value: number;
  invested: number;
};
export type TourRecentTx = {
  name: string;
  amount: number;
  category: string;
};
export type TourBill = {
  name: string;
  amount: number;
  dueLabel: string;
  paid: boolean;
};
export type TourScreenerRow = {
  symbol: string;
  name: string;
  price: number | null;
  trailingPE: number;
  roePercent: number;
  sector: string | null;
  marketCapLabel: string;
};
export type TourScreener = {
  shortlist: TourScreenerRow[];
  screenedOut: { symbol: string; reason: string }[];
  screened: number;
  total: number;
  noFundamentals: number;
};
export type TourGroceryRow = { name: string; amount: number };

const NOOP_REPLAY = (): void => undefined;

function useLoop<T>(
  steps: T[],
  stepMs: number,
  active: boolean,
  initial = 0,
): [T, () => void] {
  // Fix 11 — reduced motion renders the static final state: no
  // timers, and Replay is a no-op (the demo is already final).
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(initial);
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (!active || reduced) return;
    const timer = setTimeout(
      () => setIndex((current) => (current + 1) % steps.length),
      stepMs,
    );
    return () => clearTimeout(timer);
  }, [index, epoch, stepMs, steps.length, active, reduced]);
  const replay = () => {
    setIndex(initial);
    setEpoch((current) => current + 1);
  };
  if (reduced) return [steps[steps.length - 1]!, NOOP_REPLAY];
  return [steps[index]!, replay];
}

/** Staggered flow-in delay for elements that arrive on a loop beat. */
function flowStyle(delayMs: number): React.CSSProperties {
  return { animationDelay: `${delayMs}ms` };
}

function ReplayButton({ onReplay }: { onReplay: () => void }) {
  return (
    <button type="button" className={styles.demoReplay} onClick={onReplay}>
      ↺ Replay
    </button>
  );
}

function DemoFrame({
  label,
  children,
  onReplay,
}: {
  label: string;
  children: React.ReactNode;
  onReplay: () => void;
}) {
  return (
    <div className={styles.demoFrame}>
      {/* Fix 11 — the Fix 6 doodle tile at canvas tone fills the
        frame's breathing room behind the demo content. */}
      <DoodlePattern tone="canvas" />
      <div className={styles.demoBar}>
        <span aria-hidden="true" className={styles.windowDots} />
        <span>{label}</span>
        <ReplayButton onReplay={onReplay} />
      </div>
      <div className={styles.demoBody}>{children}</div>
    </div>
  );
}

const TYPED = "Paid ₹2,400 electricity bill";

function TransactionDemo({
  recent,
  active,
}: {
  recent: TourRecentTx[];
  active: boolean;
}) {
  const [phase, replay] = useLoop([0, 1, 2, 3], 1400, active);
  const typed = TYPED.slice(0, Math.round((phase / 3) * TYPED.length));
  return (
    <DemoFrame label="Add transaction — demo" onReplay={replay}>
      <p className={styles.demoChatBubble}>
        {typed}
        {phase < 3 && (
          <span className={styles.demoCaret} aria-hidden="true">
            ▍
          </span>
        )}
      </p>
      {phase >= 1 && (
        <div className={styles.demoCard}>
          <p className={styles.demoCardTitle}>Electricity bill — BSES</p>
          <dl className={styles.demoCardRows}>
            <div>
              <dt>Amount</dt>
              <dd>₹2,400</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>Bills &amp; Utilities</dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>Today</dd>
            </div>
          </dl>
        </div>
      )}
      {phase >= 2 && (
        <>
          <p
            className={`${styles.demoSubhead} ${styles.demoFlow}`}
            style={flowStyle(0)}
          >
            Also recorded this month
          </p>
          <ul className={styles.demoList}>
            {recent.map((tx, index) => (
              <li
                key={`${tx.name}-${tx.amount}`}
                className={styles.demoFlow}
                style={flowStyle(90 * (index + 1))}
              >
                <span>{tx.name}</span>
                <span className={styles.demoMoney}>
                  <Money value={tx.amount} />
                </span>
                <span className={styles.demoTag}>
                  {tx.category.toUpperCase()}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {phase >= 2 && (
        <p className={styles.demoToast} role="status">
          ✓ Bill recorded
        </p>
      )}
      {phase >= 3 && (
        <p className={styles.demoNote}>
          Demo text — your own bills use your own amounts.
        </p>
      )}
    </DemoFrame>
  );
}

/** "Due in 5 days" / "2 days overdue" → the demo's mono due tag. */
function dueTag(dueLabel: string): string {
  if (dueLabel === "Due today") return "DUE / TODAY";
  if (dueLabel === "Due tomorrow") return "DUE / TOMORROW";
  const inMatch = /^Due in (\d+) days$/.exec(dueLabel);
  if (inMatch) return `DUE / ${inMatch[1]} DAYS`;
  const overMatch = /^(\d+) days? overdue$/.exec(dueLabel);
  if (overMatch) return `DUE / ${overMatch[1]} DAYS OVERDUE`;
  return dueLabel.toUpperCase();
}

// The demo script pays the electricity bill — the same bill the Add
// demo records — so the amount comes from the fixture, not the script.
const DEMO_PAY_BILL = "Electricity – BSES";

function BillsDemo({ bills, active }: { bills: TourBill[]; active: boolean }) {
  const [phase, replay] = useLoop([0, 1, 2], 1600, active);
  const payBill = bills.find((bill) => bill.name === DEMO_PAY_BILL);
  const dueCount = bills.filter((bill) => !bill.paid).length;
  return (
    <DemoFrame label="Bills — demo" onReplay={replay}>
      <ul className={styles.demoList}>
        {bills.map((bill) => {
          const paidNow = phase === 2 && bill.name === DEMO_PAY_BILL;
          const paid = bill.paid || paidNow;
          return (
            <li key={bill.name} className={paid ? styles.demoPaid : undefined}>
              <span>{bill.name}</span>
              <span className={styles.demoMoney}>
                <Money value={bill.amount} />
              </span>
              <span className={styles.demoTag}>
                {paid
                  ? paidNow
                    ? "PAID / JUST NOW"
                    : "PAID"
                  : dueTag(bill.dueLabel)}
              </span>
            </li>
          );
        })}
      </ul>
      {phase >= 1 && (
        <p className={styles.demoAction}>
          {phase === 1 ? (
            <>
              Paying <Money value={payBill?.amount ?? 0} />…
            </>
          ) : (
            "✓ Paid — expense added"
          )}
        </p>
      )}
      {phase === 2 && (
        <>
          <p className={styles.demoToast} role="status">
            ✓ Bill paid — expense added
          </p>
          <p className={styles.demoNote}>
            1 of {dueCount} due bills paid —{" "}
            <Money value={payBill?.amount ?? 0} /> recorded as an expense.
          </p>
        </>
      )}
    </DemoFrame>
  );
}

function GoalsDemo({ goals, active }: { goals: TourGoal[]; active: boolean }) {
  const [phase, replay] = useLoop([0, 1, 2, 3, 4, 5], 500, active);
  const goal = goals[0]!;
  const pct = Math.round((goal.saved / goal.target) * 100);
  const fill = Math.min(100, Math.round((phase / 5) * pct));
  const savedTotal = goals.reduce((sum, other) => sum + other.saved, 0);
  const targetTotal = goals.reduce((sum, other) => sum + other.target, 0);
  return (
    <DemoFrame label="Goals — demo" onReplay={replay}>
      <p className={styles.demoCardTitle}>{goal.name}</p>
      <div
        className={styles.demoGauge}
        role="img"
        aria-label={`${goal.name} ${pct}% funded`}
      >
        <span style={{ height: `${fill}%` }} />
      </div>
      {/* Follow-up fix (1 Dec 2026): the label is the true derived
        value — the gauge bar animates 0 → pct on the loop, but the
        text must never read 0% when the goal is 50% funded. */}
      <p className={styles.demoGaugeLabel}>
        <Money value={goal.saved} /> of <Money value={goal.target} /> · {pct}%
        funded
      </p>
      <ul className={styles.demoList}>
        {goals.slice(1).map((other, index) => {
          const otherPct = Math.round((other.saved / other.target) * 100);
          return (
            <li
              key={other.name}
              className={phase >= 1 ? styles.demoFlow : undefined}
              style={phase >= 1 ? flowStyle(120 * (index + 1)) : undefined}
            >
              <span>{other.name}</span>
              <span className={styles.demoMoney}>
                <Money value={other.saved} />
              </span>
              <span className={styles.demoTag}>GOAL / {otherPct}% FUNDED</span>
              <span className={`${styles.demoBarTrack} ${styles.demoBarFull}`}>
                <span
                  style={{ width: `${otherPct}%` }}
                  className={styles.demoBarFill}
                />
              </span>
            </li>
          );
        })}
      </ul>
      <p className={styles.demoNote}>
        <Money value={savedTotal} /> saved across {goals.length} goals ·{" "}
        <Money value={targetTotal} /> total target.
      </p>
    </DemoFrame>
  );
}

function PortfolioDemo({
  holdings,
  active,
}: {
  holdings: TourHolding[];
  active: boolean;
}) {
  const [phase, replay] = useLoop([0, 1], 2200, active);
  const total = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const investedTotal = holdings.reduce(
    (sum, holding) => sum + holding.invested,
    0,
  );
  const gainTotal = total - investedTotal;
  const gainPct = investedTotal > 0 ? (gainTotal / investedTotal) * 100 : 0;
  const largest = holdings.reduce(
    (best, holding) => (holding.value > best.value ? holding : best),
    holdings[0]!,
  );
  const largestWeight = total > 0 ? (largest.value / total) * 100 : 0;
  return (
    <DemoFrame label="Portfolio — demo" onReplay={replay}>
      <ul className={styles.demoList}>
        {holdings.map((holding, index) => {
          const pct = total > 0 ? (holding.value / total) * 100 : 0;
          const gain = holding.value - holding.invested;
          const holdingGainPct =
            holding.invested > 0 ? (gain / holding.invested) * 100 : 0;
          return (
            <li key={holding.symbol}>
              <span>{holding.symbol}</span>
              <span className={styles.demoBarTrack}>
                <span
                  style={{ width: phase === 1 ? `${pct}%` : "0%" }}
                  className={styles.demoBarFill}
                />
              </span>
              <span className={styles.demoMoney}>{pct.toFixed(1)}%</span>
              {phase >= 1 && (
                <span
                  className={`${gain >= 0 ? styles.demoGain : styles.demoLoss} ${styles.demoFlow}`}
                  style={flowStyle(100 * (index + 1))}
                >
                  {gain >= 0 ? "▲ +" : "▼ −"}
                  <Money value={Math.abs(gain)} /> (
                  {holdingGainPct >= 0 ? "+" : ""}
                  {holdingGainPct.toFixed(1)}%)
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className={styles.demoNote}>
        Total value <Money value={total} /> · {gainTotal >= 0 ? "+" : "−"}
        <Money value={Math.abs(gainTotal)} /> ({gainPct >= 0 ? "+" : ""}
        {gainPct.toFixed(1)}%) overall · Largest: {largest.symbol}{" "}
        {largestWeight.toFixed(1)}% · Cash shown separately, never mixed in.
      </p>
    </DemoFrame>
  );
}

function ScreenerDemo({
  screener,
  active,
}: {
  screener: TourScreener;
  active: boolean;
}) {
  const [phase, replay] = useLoop([0, 1, 2, 3], 1400, active);
  const { shortlist, screenedOut, screened, total, noFundamentals } = screener;
  return (
    <DemoFrame label="Screener — demo" onReplay={replay}>
      <div className={styles.demoChips}>
        <span className={phase >= 1 ? styles.demoChipOn : undefined}>
          P/E &lt; 25
        </span>
        <span className={phase >= 1 ? styles.demoChipOn : undefined}>
          ROE &gt; 15%
        </span>
        <span className={phase >= 2 ? styles.demoChipOn : undefined}>
          Large cap
        </span>
      </div>
      <p className={styles.demoNote}>
        {phase === 0
          ? `${total} stocks in the sample universe · ${screened} carry fundamentals`
          : phase === 1
            ? "Applying filters…"
            : `${shortlist.length} of ${screened} match — results below`}
      </p>
      {phase >= 2 && (
        <ul className={styles.demoList}>
          {shortlist.map((row, index) => (
            <li
              key={row.symbol}
              className={styles.demoFlow}
              style={flowStyle(120 * index)}
            >
              <span>
                <strong>{row.symbol}</strong>
              </span>
              <span className={styles.demoMoney}>
                {row.price === null ? "—" : <Money value={row.price} />}
              </span>
              <span className={styles.demoFact}>P/E {row.trailingPE}</span>
              <span className={styles.demoFact}>ROE {row.roePercent}%</span>
              <span className={styles.demoTag}>
                {row.sector ? `${row.sector} · ` : ""}
                {row.marketCapLabel.toUpperCase()}
              </span>
            </li>
          ))}
        </ul>
      )}
      {phase >= 3 && (
        <>
          <p
            className={`${styles.demoSubhead} ${styles.demoFlow}`}
            style={flowStyle(0)}
          >
            Why the rest missed the cut
          </p>
          <ul className={styles.demoList}>
            {screenedOut.map((row, index) => (
              <li
                key={row.symbol}
                className={styles.demoFlow}
                style={flowStyle(90 * (index + 1))}
              >
                <span>{row.symbol}</span>
                <span className={styles.demoTag}>{row.reason}</span>
              </li>
            ))}
          </ul>
          <p className={styles.demoNote}>
            The other {noFundamentals} of {total} carry no fundamentals in the
            demo, so they can&apos;t be screened — never shown as matches.
          </p>
        </>
      )}
    </DemoFrame>
  );
}

function AiDemo({
  grocery,
  groceryBreakdown,
  active,
}: {
  grocery: { spent: number; budget: number; monthLabel: string };
  groceryBreakdown: TourGroceryRow[];
  active: boolean;
}) {
  const [phase, replay] = useLoop([0, 1, 2, 3], 1500, active, 1);
  const within = grocery.budget - grocery.spent;
  return (
    <DemoFrame label="Ask FinVerse AI — demo" onReplay={replay}>
      <p className={styles.demoChatBubble}>Did I go over my grocery budget?</p>
      {phase >= 1 && (
        <div className={styles.demoAnswer}>
          <p>
            No — you spent{" "}
            <strong>
              <Money value={grocery.spent} />
            </strong>{" "}
            on groceries in {grocery.monthLabel}, which is{" "}
            <strong>
              <Money value={within} />
            </strong>{" "}
            under your <Money value={grocery.budget} /> budget.
          </p>
          <p className={styles.demoNote}>
            Source: your recorded transactions · AI suggestion, not advice.
          </p>
        </div>
      )}
      {phase >= 2 && (
        <>
          <p
            className={`${styles.demoSubhead} ${styles.demoFlow}`}
            style={flowStyle(0)}
          >
            Where it went — {grocery.monthLabel}
          </p>
          <ul className={styles.demoList}>
            {groceryBreakdown.map((row, index) => (
              <li
                key={row.name}
                className={styles.demoFlow}
                style={flowStyle(90 * (index + 1))}
              >
                <span>{row.name}</span>
                <span className={styles.demoMoney}>
                  <Money value={row.amount} />
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.demoNote}>
            {groceryBreakdown.length} grocery transactions in{" "}
            {grocery.monthLabel}.
          </p>
        </>
      )}
      {phase >= 3 && (
        <p className={styles.demoToast} role="status">
          ✓ Answer verified against your data
        </p>
      )}
    </DemoFrame>
  );
}

const SLIDES = [
  {
    id: "add",
    index: "01",
    label: "Add transaction",
    title: "Type it like you said it.",
    body: "Plain words become a recorded transaction — merchant, category and amount parsed, then reviewed before anything is saved.",
  },
  {
    id: "bills",
    index: "02",
    label: "Bills",
    title: "Nothing due slips past.",
    body: "Every bill carries its due date in plain sight. Pay one and the matching expense is recorded automatically.",
  },
  {
    id: "goals",
    index: "03",
    label: "Goals",
    title: "Watch the gauge fill.",
    body: "Emergency fund, Goa trip, new laptop — each goal is its own pot, kept separate from money you can spend.",
  },
  {
    id: "portfolio",
    index: "04",
    label: "Portfolio",
    title: "See what you actually own.",
    body: "Holdings, allocation and returns from your own records — cash labelled separately, so the total always adds up.",
  },
  {
    id: "screener",
    index: "05",
    label: "Screener",
    title: "Narrow the market to a shortlist.",
    body: "Filters and plain-words questions over the same universe the market page uses — no stock appears without a price.",
  },
  {
    id: "ai",
    index: "06",
    label: "AI chat",
    title: "Ask why. See the numbers.",
    body: "Every answer shows the figures and sources behind it, and says so when a figure can't be verified.",
  },
] as const;

export default function LandingTour({
  goals,
  holdings,
  grocery,
  recent,
  bills,
  screener,
  groceryBreakdown,
}: {
  goals: TourGoal[];
  holdings: TourHolding[];
  grocery: { spent: number; budget: number; monthLabel: string };
  recent: TourRecentTx[];
  bills: TourBill[];
  screener: TourScreener;
  groceryBreakdown: TourGroceryRow[];
}) {
  const [active, setActive] = useState(0);
  const deckRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  // Dec 2026 (Vivek: "phased wire") — the left copy reveals in
  // phases when its slide becomes active: eyebrow, then headline,
  // then body, 140ms apart, via the fv-motion-reveal token (the
  // same token the section Reveal uses). The class is removed when
  // the slide goes inactive, so re-entering a slide replays the
  // sequence. Reduced motion keeps the class off entirely — the
  // text is simply present.
  const reducedMotion = useReducedMotion();
  // 13 Dec 2026 (Vivek: "cards bilkul flow karte dikhte") — the flow
  // stack. On wide screens with motion allowed, the deck becomes a
  // tall scroll track with a sticky stage; every story is a full card
  // that flows in from the right, settles centre stage, then swings
  // out left in 3D (technique after Wispr Flow's scroll-driven card
  // flow and Awwwards scroll-triggered 3D; our own cards). Elsewhere (phones, reduced motion, no
  // JS) the cards are a plain vertical list, nothing hidden.
  const [flow, setFlow] = useState(false);

  useEffect(() => {
    const wide = window.matchMedia("(min-width: 901px)");
    const update = () => setFlow(wide.matches && !reducedMotion);
    update();
    wide.addEventListener("change", update);
    return () => wide.removeEventListener("change", update);
  }, [reducedMotion]);

  // Flow mode: scroll position -> one continuous story index `f`.
  // Card i sits at p = i - f (--p, and its size --a): p > 0 still
  // coming in from the right, p < 0 done and swinging out left.
  // Written straight to the cards' style so scrolling never
  // re-renders React; only `active` does.
  useEffect(() => {
    if (!flow) return;
    const deck = deckRef.current;
    if (!deck) return;
    const cards = slideRefs.current;
    const count = cards.length;
    let frame = 0;
    // Smoothing: the cards glide toward the scroll position instead
    // of jumping with each mouse-wheel step (~100px on Windows). Each
    // frame closes 14% of the gap; the loop stops once settled.
    let target = 0;
    let current = -1;
    const measure = () => {
      const rect = deck.getBoundingClientRect();
      const range = Math.max(1, rect.height - window.innerHeight);
      const t = Math.min(1, Math.max(0, -rect.top / range));
      target = t * (count - 1);
    };
    const paint = () => {
      frame = 0;
      measure();
      const gap = target - current;
      current =
        current < 0 || Math.abs(gap) < 0.002 ? target : current + gap * 0.14;
      cards.forEach((card, i) => {
        if (!card) return;
        const clamped = Math.min(2, Math.max(-2, i - current));
        card.style.setProperty("--p", clamped.toFixed(4));
        card.style.setProperty("--a", Math.abs(clamped).toFixed(4));
      });
      setActive(Math.round(current));
      if (current !== target) frame = requestAnimationFrame(paint);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      for (const card of cards) {
        card?.style.removeProperty("--p");
        card?.style.removeProperty("--a");
      }
    };
  }, [flow]);

  // List mode: the slide most in view is the active one.
  useEffect(() => {
    if (flow) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const index = Number(
              (entry.target as HTMLElement).dataset.slideIndex,
            );
            if (Number.isFinite(index)) setActive(index);
          }
        }
      },
      { threshold: 0.55 },
    );
    for (const el of slideRefs.current) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [flow]);

  const goTo = (index: number) => {
    // Phase 6: reduced motion takes the instant jump — the smooth
    // scroll is the tour animation, and the global
    // `scroll-behavior: auto` override does not cover an explicit
    // behavior:"smooth" here.
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const deck = deckRef.current;
    if (flow && deck) {
      // Flow mode: scroll the page to where story `index` is settled.
      const rect = deck.getBoundingClientRect();
      const range = Math.max(1, rect.height - window.innerHeight);
      const count = slideRefs.current.length;
      window.scrollTo({
        top: window.scrollY + rect.top + (index / (count - 1)) * range,
        behavior: reduced ? "auto" : "smooth",
      });
      return;
    }
    slideRefs.current[index]?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "nearest",
    });
  };

  return (
    <section id="tour" className={styles.tour} aria-labelledby="tour-heading">
      <div className={styles.tourHead}>
        <p className={styles.eyebrow}>TOUR / SIX STORIES</p>
        <h2 id="tour-heading" className={styles.sectionTitle}>
          One product, six <em className={styles.accent}>jobs</em>.
        </h2>
      </div>
      <div className={styles.tourProgress} aria-hidden="true">
        <span style={{ width: `${((active + 1) / SLIDES.length) * 100}%` }} />
      </div>
      <div className={styles.tourLayout}>
        <ol className={styles.tourRail} aria-label="Tour stories">
          {SLIDES.map((slide, index) => (
            <li key={slide.id}>
              <button
                type="button"
                aria-current={index === active ? "step" : undefined}
                onClick={() => goTo(index)}
              >
                <span className={styles.tourTick}>{slide.index}</span>
                <span>{slide.label}</span>
              </button>
            </li>
          ))}
        </ol>
        <div
          ref={deckRef}
          className={
            flow ? `${styles.tourDeck} ${styles.tourFlowOn}` : styles.tourDeck
          }
          style={{ "--tour-count": SLIDES.length } as CSSProperties}
        >
          <div className={styles.tourStage}>
            {SLIDES.map((slide, index) => (
              <article
                key={slide.id}
                ref={(el) => {
                  slideRefs.current[index] = el;
                }}
                data-slide-index={index}
                className={`${styles.tourSlide} ${styles.tourCard} ${
                  index % 2 === 0 ? styles.tourToneInk : styles.tourTonePaper
                }`}
                style={{ zIndex: index + 1 } as CSSProperties}
                aria-labelledby={`tour-${slide.id}-heading`}
              >
                <span className={styles.tourCardNum} aria-hidden="true">
                  {slide.index}
                </span>
                <div className={styles.tourCopy}>
                  <p
                    className={
                      index === active && !reducedMotion
                        ? `${styles.eyebrow} fv-motion-reveal`
                        : styles.eyebrow
                    }
                    style={{ "--fv-delay": "0ms" } as CSSProperties}
                  >
                    {slide.index} / {slide.label.toUpperCase()}
                  </p>
                  <h3
                    id={`tour-${slide.id}-heading`}
                    className={
                      index === active && !reducedMotion
                        ? "fv-motion-reveal"
                        : undefined
                    }
                    style={{ "--fv-delay": "140ms" } as CSSProperties}
                  >
                    {slide.title}
                  </h3>
                  <p
                    className={
                      index === active && !reducedMotion
                        ? "fv-motion-reveal"
                        : undefined
                    }
                    style={{ "--fv-delay": "280ms" } as CSSProperties}
                  >
                    {slide.body}
                  </p>
                </div>
                <div className={styles.tourDemo}>
                  {slide.id === "add" && (
                    <TransactionDemo
                      recent={recent}
                      active={index === active}
                    />
                  )}
                  {slide.id === "bills" && (
                    <BillsDemo bills={bills} active={index === active} />
                  )}
                  {slide.id === "goals" && (
                    <GoalsDemo goals={goals} active={index === active} />
                  )}
                  {slide.id === "portfolio" && (
                    <PortfolioDemo
                      holdings={holdings}
                      active={index === active}
                    />
                  )}
                  {slide.id === "screener" && (
                    <ScreenerDemo
                      screener={screener}
                      active={index === active}
                    />
                  )}
                  {slide.id === "ai" && (
                    <AiDemo
                      grocery={grocery}
                      groceryBreakdown={groceryBreakdown}
                      active={index === active}
                    />
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
