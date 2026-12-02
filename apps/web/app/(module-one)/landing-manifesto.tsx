"use client";

/**
 * Phase 2 — manifesto (plan v1.0 §5/§8, super.money About): one
 * paragraph that fills grey → ink word-by-word on scroll. An
 * IntersectionObserver + scroll progress set each word's fill;
 * reduced motion renders the whole paragraph in ink.
 *
 * Fix 13 — the right half is no longer empty: a phone mockup shows
 * a day in the life of a FinVerse user, looping morning → midday →
 * afternoon → evening. Every figure in the phone arrives as the
 * `day` prop from the guest fixtures (landing-page.tsx): the net
 * worth, two real fixture transactions as the day's expenses, and
 * the real saved/target goal pairs — the phone invents nothing.
 * Under prefers-reduced-motion the loop renders its final beat,
 * the evening summary, with no timers (the tour's useLoop
 * pattern). The phone sits in its own grid column and never
 * touches the fill paragraph, which keeps working exactly as
 * before.
 */
import { useEffect, useRef, useState } from "react";
import { Money } from "../../lib/money";
import { useReducedMotion } from "../../lib/reduced-motion";
import styles from "./landing.module.css";

const WORDS =
  "Money is not a number on a screen. It is the rent that is already due, the trip you are saving for, the month that has to add up. FinVerse keeps every rupee where you can see it — what came in, what went out, what is working, and what is still waiting for its job.".split(
    " ",
  );

export type ManifestoGoal = { name: string; saved: number; target: number };
export type ManifestoExpense = {
  name: string;
  amount: number;
  category: string;
};

/**
 * One demo day, built from the guest fixtures. Net worth is cash +
 * holdings at current value − debt (guestAuthPreview); expenses are
 * real fixture transactions (negative amounts, the Transaction
 * convention); goals are the real saved/target pairs.
 */
export type ManifestoDay = {
  netWorth: number | null;
  cash: number;
  invested: number;
  debt: number;
  expenses: ManifestoExpense[];
  spentToday: number;
  goals: ManifestoGoal[];
  goalsSaved: number;
  goalsTarget: number;
};

const NOOP_REPLAY = (): void => undefined;

/** The tour's loop (landing-tour.tsx): reduced motion renders the
 * static final step — here the evening summary — with no timers,
 * and Replay is a no-op (the demo is already final). */
function useLoop<T>(
  steps: T[],
  stepMs: number,
  active: boolean,
  initial = 0,
): [T, () => void] {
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

const BEATS = [
  { label: "Morning", time: "8:00 AM" },
  { label: "Midday", time: "1:00 PM" },
  { label: "Afternoon", time: "5:00 PM" },
  { label: "Evening", time: "9:00 PM" },
] as const;

function MorningBeat({ day }: { day: ManifestoDay }) {
  return (
    <>
      <p className={styles.phoneEyebrow}>NET WORTH / THIS MORNING</p>
      <p className={styles.phoneBig}>
        {day.netWorth === null ? "—" : <Money value={day.netWorth} />}
      </p>
      <p className={styles.phoneNote}>Savings + investments − debt</p>
      <dl className={styles.phoneRows}>
        <div className={styles.phoneRow} style={flowStyle(120)}>
          <dt>Cash &amp; savings</dt>
          <dd>
            <Money value={day.cash} />
          </dd>
        </div>
        <div className={styles.phoneRow} style={flowStyle(240)}>
          <dt>Investments</dt>
          <dd>
            <Money value={day.invested} />
          </dd>
        </div>
        <div className={styles.phoneRow} style={flowStyle(360)}>
          <dt>Debt</dt>
          <dd>
            <Money value={day.debt} />
          </dd>
        </div>
      </dl>
    </>
  );
}

function MiddayBeat({ day }: { day: ManifestoDay }) {
  return (
    <>
      <p className={styles.phoneEyebrow}>ADD EXPENSE / MIDDAY</p>
      <p className={styles.phoneTitle}>Two spends, logged in seconds</p>
      <ul className={styles.phoneRows}>
        {day.expenses.map((tx, index) => (
          <li
            key={tx.name}
            className={styles.phoneRow}
            style={flowStyle(120 + index * 140)}
          >
            <span>
              <span className={styles.phoneRowName}>{tx.name}</span>
              <span className={styles.phoneRowSub}>{tx.category}</span>
            </span>
            <Money value={tx.amount} />
          </li>
        ))}
      </ul>
      <p className={styles.phoneFoot} style={flowStyle(420)}>
        Spent today <Money value={day.spentToday} />
      </p>
    </>
  );
}

function AfternoonBeat({ day }: { day: ManifestoDay }) {
  const percent =
    day.goalsTarget > 0
      ? Math.round((day.goalsSaved / day.goalsTarget) * 100)
      : 0;
  return (
    <>
      <p className={styles.phoneEyebrow}>GOALS / AFTERNOON</p>
      <p className={styles.phoneTitle}>
        <Money value={day.goalsSaved} /> of <Money value={day.goalsTarget} />
      </p>
      <p className={styles.phoneNote}>
        {percent}% funded across {day.goals.length} goals
      </p>
      <ul className={styles.phoneRows}>
        {day.goals.map((goal, index) => {
          const share = goal.target > 0 ? goal.saved / goal.target : 0;
          return (
            <li
              key={goal.name}
              className={styles.phoneGoal}
              style={flowStyle(120 + index * 140)}
            >
              <div className={styles.phoneRow}>
                <span>{goal.name}</span>
                <span>{Math.round(share * 100)}%</span>
              </div>
              <div className={styles.phoneGoalTrack}>
                <span
                  className={styles.phoneGoalFill}
                  style={{ "--fill": share } as React.CSSProperties}
                />
              </div>
              <p className={styles.phoneRowSub}>
                <Money value={goal.saved} /> of <Money value={goal.target} />
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function EveningBeat({ day }: { day: ManifestoDay }) {
  const percent =
    day.goalsTarget > 0
      ? Math.round((day.goalsSaved / day.goalsTarget) * 100)
      : 0;
  return (
    <>
      <p className={styles.phoneEyebrow}>TODAY / EVENING</p>
      <p className={styles.phoneTitle}>The day, added up</p>
      <dl className={styles.phoneRows}>
        <div className={styles.phoneRow} style={flowStyle(120)}>
          <dt>Spent today</dt>
          <dd>
            <Money value={day.spentToday} />
            <span className={styles.phoneRowSub}>
              {" "}
              · {day.expenses.length} expenses
            </span>
          </dd>
        </div>
        <div className={styles.phoneRow} style={flowStyle(240)}>
          <dt>Net worth</dt>
          <dd>
            {day.netWorth === null ? "—" : <Money value={day.netWorth} />}
          </dd>
        </div>
        <div className={styles.phoneRow} style={flowStyle(360)}>
          <dt>Goals funded</dt>
          <dd>{percent}%</dd>
        </div>
        <div className={styles.phoneRow} style={flowStyle(480)}>
          <dt>Cash &amp; savings</dt>
          <dd>
            <Money value={day.cash} />
          </dd>
        </div>
      </dl>
      <p className={styles.phoneFoot} style={flowStyle(600)}>
        Every rupee, where you can see it.
      </p>
    </>
  );
}

function ManifestoPhone({ day }: { day: ManifestoDay }) {
  const wrapRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setActive(entry?.isIntersecting ?? false),
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // 2.6s a beat, ~10s a day; the loop only runs while the phone is
  // on screen. Reduced motion renders the evening summary (beat 3).
  const [beat, replay] = useLoop([0, 1, 2, 3], 2600, active);
  return (
    <figure
      ref={wrapRef}
      className={styles.manifestoPhone}
      aria-label="A day using FinVerse, on a phone: morning balance check, midday expenses, afternoon goals, evening summary"
    >
      <div className={styles.phone}>
        <div className={styles.phoneStatus}>
          <span>{BEATS[beat]!.time}</span>
          <span className={styles.phoneIsland} aria-hidden="true" />
          <span className={styles.phoneStatusRight}>
            <svg width="17" height="11" viewBox="0 0 17 11" aria-hidden="true">
              <rect
                x="0"
                y="7"
                width="3"
                height="4"
                rx="0.5"
                fill="currentColor"
              />
              <rect
                x="4.5"
                y="5"
                width="3"
                height="6"
                rx="0.5"
                fill="currentColor"
              />
              <rect
                x="9"
                y="2.5"
                width="3"
                height="8.5"
                rx="0.5"
                fill="currentColor"
              />
              <rect
                x="13.5"
                y="0"
                width="3"
                height="11"
                rx="0.5"
                fill="currentColor"
              />
            </svg>
            <svg width="25" height="12" viewBox="0 0 25 12" aria-hidden="true">
              <rect
                x="0.5"
                y="0.5"
                width="21"
                height="11"
                rx="3.5"
                fill="none"
                stroke="currentColor"
                opacity="0.4"
              />
              <rect
                x="2"
                y="2"
                width="16"
                height="8"
                rx="2"
                fill="currentColor"
              />
              <rect
                x="22.5"
                y="4"
                width="2"
                height="4"
                rx="1"
                fill="currentColor"
                opacity="0.4"
              />
            </svg>
            <span className={styles.phoneDemoTag}>Demo data</span>
          </span>
        </div>
        <div className={styles.phoneAppBar}>
          <span className={styles.phoneWordmark}>FinVerse</span>
          <span className={styles.phoneBeatLabel}>{BEATS[beat]!.label}</span>
        </div>
        <div className={styles.phoneScreen} key={beat}>
          {beat === 0 && <MorningBeat day={day} />}
          {beat === 1 && <MiddayBeat day={day} />}
          {beat === 2 && <AfternoonBeat day={day} />}
          {beat === 3 && <EveningBeat day={day} />}
        </div>
        <div className={styles.phoneHomeBar} aria-hidden="true" />
      </div>
      <div className={styles.phoneControls}>
        <div className={styles.phoneDots} aria-hidden="true">
          {BEATS.map((beatDef, index) => (
            <span
              key={beatDef.label}
              className={index === beat ? styles.phoneDotOn : styles.phoneDot}
            />
          ))}
        </div>
        <button type="button" className={styles.demoReplay} onClick={replay}>
          ↺ Replay
        </button>
      </div>
      <figcaption className={styles.phoneCaption}>
        A demo day, built from the guest profile&apos;s real figures — the
        morning net worth, two real expenses and the real goals.
      </figcaption>
    </figure>
  );
}

export default function LandingManifesto({ day }: { day: ManifestoDay }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // Phase 6: the preference comes from the shared external store
  // (lib/reduced-motion.ts) — a lazy matchMedia initializer would
  // render different word classes than the SSR HTML and fail
  // hydration (React #418). Reduced motion renders the whole
  // paragraph in ink (the `filled` derivation below).
  const reducedMotion = useReducedMotion();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      // The mount race: this effect's first update() runs while the
      // store still holds the server snapshot (false), so the flag
      // is re-checked here instead of trusting the closure.
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const rect = el.getBoundingClientRect();
      const viewport = window.innerHeight;
      // Follow-up fix (1 Dec 2026): the fill completes when the
      // paragraph's bottom crosses the 85% line — i.e. once the whole
      // paragraph is in view. The old denominator (height + 30% of
      // the viewport) demanded the bottom reach 55% of the viewport
      // before the last words filled, so at a normal reading scroll
      // position the final lines stayed pale indefinitely.
      const p =
        rect.height > 0
          ? Math.min(1, Math.max(0, (viewport * 0.85 - rect.top) / rect.height))
          : 1;
      setProgress(p);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  // The fill derives from the flag, not only the scroll progress —
  // the scroll effect's first update() runs while the store still
  // holds the server snapshot, and would otherwise leave
  // reduced-motion users at progress 0.
  const filled = Math.round((reducedMotion ? 1 : progress) * WORDS.length);
  return (
    <section className={styles.manifesto} aria-labelledby="manifesto-heading">
      <div className={styles.manifestoGrid}>
        <div className={styles.manifestoCopy}>
          <p className={styles.eyebrow}>MANIFESTO / WHY FINVERSE EXISTS</p>
          <h2 id="manifesto-heading" className="sr-only">
            Why FinVerse exists
          </h2>
          <p ref={ref} className={styles.manifestoText}>
            {WORDS.map((word, index) => (
              <span
                key={`${word}-${index}`}
                className={
                  index < filled
                    ? styles.manifestoWordOn
                    : styles.manifestoWordOff
                }
              >
                {word}{" "}
              </span>
            ))}
          </p>
        </div>
        <ManifestoPhone day={day} />
      </div>
    </section>
  );
}
