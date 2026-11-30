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
 */
import { useEffect, useRef, useState } from "react";
import { Money } from "../../lib/money";
import styles from "./landing.module.css";

export type TourGoal = { name: string; saved: number; target: number };
export type TourHolding = { symbol: string; value: number };

function useLoop<T>(
  steps: T[],
  stepMs: number,
  active: boolean,
  initial = 0,
): [T, () => void] {
  const [index, setIndex] = useState(initial);
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(
      () => setIndex((current) => (current + 1) % steps.length),
      stepMs,
    );
    return () => clearTimeout(timer);
  }, [index, epoch, stepMs, steps.length, active]);
  const replay = () => {
    setIndex(initial);
    setEpoch((current) => current + 1);
  };
  return [steps[index]!, replay];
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

function TransactionDemo({ active }: { active: boolean }) {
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

function BillsDemo({ active }: { active: boolean }) {
  const [phase, replay] = useLoop([0, 1, 2], 1600, active);
  return (
    <DemoFrame label="Bills — demo" onReplay={replay}>
      <ul className={styles.demoList}>
        <li>
          <span>Electricity — BSES</span>
          <span className={styles.demoMoney}>₹1,850</span>
          <span className={styles.demoTag}>DUE / 2 DAYS OVERDUE</span>
        </li>
        <li>
          <span>Broadband — JioFiber</span>
          <span className={styles.demoMoney}>₹999</span>
          <span className={styles.demoTag}>DUE / TOMORROW</span>
        </li>
        <li>
          <span>House rent</span>
          <span className={styles.demoMoney}>₹18,000</span>
          <span className={styles.demoTag}>DUE / 5 DAYS</span>
        </li>
      </ul>
      {phase >= 1 && (
        <p className={styles.demoAction}>
          {phase === 1 ? "Paying ₹1,850…" : "✓ Paid — expense added"}
        </p>
      )}
      {phase === 2 && (
        <p className={styles.demoToast} role="status">
          ✓ Bill paid — expense added
        </p>
      )}
    </DemoFrame>
  );
}

function GoalsDemo({ goals, active }: { goals: TourGoal[]; active: boolean }) {
  const [phase, replay] = useLoop([0, 1, 2, 3, 4, 5], 500, active);
  const goal = goals[0]!;
  const pct = Math.round((goal.saved / goal.target) * 100);
  const fill = Math.min(100, Math.round((phase / 5) * pct));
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
      <p className={styles.demoGaugeLabel}>
        <Money value={goal.saved} /> of <Money value={goal.target} /> · {fill}%
        funded
      </p>
      <ul className={styles.demoList}>
        {goals.slice(1).map((other) => (
          <li key={other.name}>
            <span>{other.name}</span>
            <span className={styles.demoMoney}>
              <Money value={other.saved} />
            </span>
            <span className={styles.demoTag}>
              GOAL / {Math.round((other.saved / other.target) * 100)}% FUNDED
            </span>
          </li>
        ))}
      </ul>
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
  return (
    <DemoFrame label="Portfolio — demo" onReplay={replay}>
      <ul className={styles.demoList}>
        {holdings.map((holding) => {
          const pct = total > 0 ? (holding.value / total) * 100 : 0;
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
            </li>
          );
        })}
      </ul>
      <p className={styles.demoNote}>
        Total value <Money value={total} /> · 4 holdings · Cash shown
        separately, never mixed in.
      </p>
    </DemoFrame>
  );
}

function ScreenerDemo({ active }: { active: boolean }) {
  const [phase, replay] = useLoop([0, 1, 2], 1500, active);
  const rows = [
    { symbol: "RELIANCE.NS", note: "Energy · Large cap" },
    { symbol: "TCS.NS", note: "IT · Large cap" },
    { symbol: "INFY.NS", note: "IT · Large cap" },
  ];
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
          ? "17 stocks in the sample universe"
          : phase === 1
            ? "Applying filters…"
            : "3 of 17 match — results below"}
      </p>
      {phase >= 2 && (
        <ul className={styles.demoList}>
          {rows.map((row) => (
            <li key={row.symbol}>
              <span>{row.symbol}</span>
              <span className={styles.demoTag}>{row.note}</span>
            </li>
          ))}
        </ul>
      )}
    </DemoFrame>
  );
}

function AiDemo({
  grocery,
  active,
}: {
  grocery: { spent: number; budget: number; monthLabel: string };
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
}: {
  goals: TourGoal[];
  holdings: TourHolding[];
  grocery: { spent: number; budget: number; monthLabel: string };
}) {
  const [active, setActive] = useState(0);
  const deckRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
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
      { root: deckRef.current, threshold: 0.55 },
    );
    for (const el of slideRefs.current) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const goTo = (index: number) => {
    // Phase 6: reduced motion takes the instant jump — the smooth
    // snap is the tour-deck animation, and the global
    // `scroll-behavior: auto` override does not cover an explicit
    // behavior:"smooth" here.
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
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
          One product, six jobs.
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
        <div ref={deckRef} className={styles.tourDeck}>
          {SLIDES.map((slide, index) => (
            <article
              key={slide.id}
              ref={(el) => {
                slideRefs.current[index] = el;
              }}
              data-slide-index={index}
              className={styles.tourSlide}
              aria-labelledby={`tour-${slide.id}-heading`}
            >
              <div className={styles.tourCopy}>
                <p className={styles.eyebrow}>
                  {slide.index} / {slide.label.toUpperCase()}
                </p>
                <h3 id={`tour-${slide.id}-heading`}>{slide.title}</h3>
                <p>{slide.body}</p>
              </div>
              <div className={styles.tourDemo}>
                {slide.id === "add" && (
                  <TransactionDemo active={index === active} />
                )}
                {slide.id === "bills" && (
                  <BillsDemo active={index === active} />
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
                  <ScreenerDemo active={index === active} />
                )}
                {slide.id === "ai" && (
                  <AiDemo grocery={grocery} active={index === active} />
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
