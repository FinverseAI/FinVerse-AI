"use client";

/**
 * Phase 2 — manifesto (plan v1.0 §5/§8, super.money About): one
 * paragraph that fills grey → ink word-by-word on scroll. An
 * IntersectionObserver + scroll progress set each word's fill;
 * reduced motion renders the whole paragraph in ink.
 *
 * Fix 13 — the right half is no longer empty: a phone mockup shows
 * a day in the life of a FinVerse user. Dec 2026 rebuild to the
 * user's reference: one composed afternoon screen (net worth, real
 * expenses, goals) in a realistic iPhone frame with floating Rent
 * due / Goa trip cards. Every figure still arrives as the `day`
 * prop from the guest fixtures (landing-page.tsx) — the phone
 * invents nothing. The phone sits in its own grid column and
 * never touches the fill paragraph, which keeps working exactly
 * as before.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Money, formatINR } from "../../lib/money";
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

/** Staggered flow-in delay for elements that arrive on screen. */
function flowStyle(delayMs: number): React.CSSProperties {
  return { animationDelay: `${delayMs}ms` };
}

/** Small stroke icons for the phone rows (decorative). */
function PhoneIcon({ kind }: { kind: string }) {
  const paths: Record<string, React.ReactNode> = {
    bolt: <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2z" />,
    home: (
      <>
        <path d="M3 11.5 12 4l9 7.5" />
        <path d="M5.5 10v10h13V10" />
        <path d="M9.5 20v-6h5v6" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3l7 2.5V11c0 4.5-3 8-7 10-4-2-7-5.5-7-10V5.5L12 3z" />
        <path d="M12 8v6M9 11h6" />
      </>
    ),
    plane: <path d="M21 3 10.5 13.5M21 3l-6.8 18-3.7-7.5L3 9.8 21 3z" />,
    laptop: (
      <>
        <rect x="5" y="5" width="14" height="10" rx="1.5" />
        <path d="M3 19h18" />
      </>
    ),
    calendar: (
      <>
        <rect x="3.5" y="5" width="17" height="16" rx="2.5" />
        <path d="M3.5 10h17M8 3v4M16 3v4" />
      </>
    ),
    pin: (
      <>
        <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z" />
        <circle cx="12" cy="10" r="2.6" />
      </>
    ),
    leaf: <path d="M5 19C5 10 11 4.5 20 4c.5 9-5 15-14 15M5 19c0-5 3-9 8-11" />,
  };
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[kind] ?? paths.leaf}
    </svg>
  );
}

const EXPENSE_ICONS = ["bolt", "home"];
const GOAL_ICONS = ["shield", "plane", "laptop"];

/**
 * 13 Dec 2026 (Vivek: "iss phone ko bhi ek live application ki tarah
 * banao, ek real phone ke andar chalte huwe") — the phone runs like an
 * app. The screen is a real scroll container; a demo loop drives a
 * fingertip that swipes up to the goals, taps Goa trip (row lights,
 * the floating Goa card pops), swipes back to the top, and waits.
 * Pointer over the phone pauses the demo so the visitor can scroll it
 * themselves. Only runs on screen, never under reduced motion (the
 * screen then shows everything, static, as before).
 */
/** No-op subscription: the store never changes; only the server /
 * client snapshot difference matters (false in SSR, true after). */
const noopSubscribe = () => () => {};

type Touch = { x: number; y: number; mode: "idle" | "swipe" | "tap" };

function useLivePhone(enabled: boolean) {
  const phoneRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const tapRef = useRef<HTMLLIElement>(null);
  const [touch, setTouch] = useState<Touch>({ x: 0, y: 0, mode: "idle" });
  const [tapped, setTapped] = useState(false);

  useEffect(() => {
    const phone = phoneRef.current;
    const screen = screenRef.current;
    if (!enabled || !phone || !screen) return;
    let cancelled = false;
    let visible = false;
    let paused = false;
    let raf = 0;

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    // Wait while off screen or while the visitor is driving.
    const gate = async () => {
      while (!cancelled && (!visible || paused)) await sleep(250);
    };
    const ease = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const fingerAt = (yFraction: number, mode: Touch["mode"]) => {
      const box = phone.getBoundingClientRect();
      setTouch({ x: box.width * 0.62, y: box.height * yFraction, mode });
    };
    // Scroll the screen with a fingertip dragging the opposite way.
    const swipe = (to: number, ms: number, fromY: number, toY: number) =>
      new Promise<void>((resolve) => {
        const from = screen.scrollTop;
        const start = performance.now();
        const step = (now: number) => {
          if (cancelled) return resolve();
          const t = Math.min(1, (now - start) / ms);
          const k = ease(t);
          screen.scrollTop = from + (to - from) * k;
          fingerAt(fromY + (toY - fromY) * k, "swipe");
          if (t < 1) raf = requestAnimationFrame(step);
          else resolve();
        };
        raf = requestAnimationFrame(step);
      });

    const loop = async () => {
      await sleep(1600);
      while (!cancelled) {
        await gate();
        const max = screen.scrollHeight - screen.clientHeight;
        await swipe(max, 1500, 0.78, 0.34);
        setTouch((t) => ({ ...t, mode: "idle" }));
        await sleep(700);
        await gate();
        const row = tapRef.current;
        if (row) {
          const box = phone.getBoundingClientRect();
          const r = row.getBoundingClientRect();
          setTouch({
            x: r.left - box.left + r.width * 0.5,
            y: r.top - box.top + r.height * 0.4,
            mode: "tap",
          });
          setTapped(true);
          await sleep(1400);
          setTapped(false);
          setTouch((t) => ({ ...t, mode: "idle" }));
        }
        await sleep(600);
        await gate();
        await swipe(0, 1300, 0.3, 0.74);
        setTouch((t) => ({ ...t, mode: "idle" }));
        await sleep(2600);
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = Boolean(entry?.isIntersecting);
      },
      { threshold: 0.35 },
    );
    observer.observe(phone);
    const pause = () => {
      paused = true;
      setTouch((t) => ({ ...t, mode: "idle" }));
    };
    const resume = () => {
      paused = false;
    };
    phone.addEventListener("pointerenter", pause);
    phone.addEventListener("pointerleave", resume);
    void loop();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      phone.removeEventListener("pointerenter", pause);
      phone.removeEventListener("pointerleave", resume);
    };
  }, [enabled]);

  return { phoneRef, screenRef, tapRef, touch, tapped };
}

/**
 * Dec 2026 rebuild (user reference): one composed afternoon screen
 * in a realistic iPhone frame — net worth card, the two real
 * fixture expenses, the three real goals — with floating Rent due
 * and Goa trip cards overlapping the frame. Every figure still
 * arrives as the `day` prop from the guest fixtures; the phone
 * invents nothing. Replay remounts the screen so the flow-in and
 * goal-bar animations run again (static under reduced motion).
 */
function ManifestoPhone({ day }: { day: ManifestoDay }) {
  const [epoch, setEpoch] = useState(0);
  const reducedMotion = useReducedMotion();
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  // Live only after hydration (the server HTML stays the static,
  // complete screen) and never under reduced motion.
  const live = mounted && !reducedMotion;
  const { phoneRef, screenRef, tapRef, touch, tapped } = useLivePhone(live);
  const percent =
    day.goalsTarget > 0
      ? Math.round((day.goalsSaved / day.goalsTarget) * 100)
      : 0;
  const rent = day.expenses.find((tx) => tx.category === "Rent");
  const trip = day.goals.find((goal) => goal.name === "Goa trip");
  const tripShare = trip && trip.target > 0 ? trip.saved / trip.target : 0;
  return (
    <figure
      className={styles.manifestoPhone}
      aria-label="FinVerse on a phone in the afternoon: net worth, real expenses and goals, from the guest demo profile"
    >
      <div className={styles.phoneStage} key={epoch}>
        {rent && (
          <div
            className={`${styles.phoneFloatCard} ${styles.phoneFloatRent} ${styles.demoFlow}`}
            style={flowStyle(500)}
          >
            <span className={styles.phoneFloatIcon}>
              <PhoneIcon kind="calendar" />
            </span>
            <span>
              <span className={styles.phoneFloatTitle}>Rent due</span>
              <span className={styles.phoneFloatAmount}>
                <Money value={Math.abs(rent.amount)} />
              </span>
              <span className={styles.phoneFloatSub}>Due tomorrow</span>
            </span>
          </div>
        )}
        <div className={styles.phoneFrame}>
          <span className={styles.phoneButtonLeft} aria-hidden="true" />
          <span className={styles.phoneButtonRight} aria-hidden="true" />
          <div
            ref={phoneRef}
            className={
              live ? `${styles.phone} ${styles.phoneLive}` : styles.phone
            }
          >
            {/* Glass: a glare band that follows the cursor tilt. */}
            <span className={styles.phoneGlass} aria-hidden="true" />
            {live && (
              <span
                className={`${styles.phoneTouch} ${
                  touch.mode === "tap"
                    ? styles.phoneTouchTap
                    : touch.mode === "swipe"
                      ? styles.phoneTouchSwipe
                      : ""
                }`}
                style={{ left: touch.x, top: touch.y }}
                aria-hidden="true"
              />
            )}
            <div className={styles.phoneStatus}>
              <span className={styles.phoneTime}>5:08 PM</span>
              <span className={styles.phoneIsland} aria-hidden="true">
                <span className={styles.phoneLens} />
              </span>
              <span className={styles.phoneStatusRight}>
                <svg
                  width="17"
                  height="11"
                  viewBox="0 0 17 11"
                  aria-hidden="true"
                >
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
                <svg
                  width="16"
                  height="12"
                  viewBox="0 0 16 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M1.5 4.5a10 10 0 0 1 13 0M4 7.5a6 6 0 0 1 8 0" />
                  <circle
                    cx="8"
                    cy="10.2"
                    r="1"
                    fill="currentColor"
                    stroke="none"
                  />
                </svg>
                <svg
                  width="25"
                  height="12"
                  viewBox="0 0 25 12"
                  aria-hidden="true"
                >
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
                <span className={styles.phoneDemoTag}>DEMO DATA</span>
              </span>
            </div>
            <div className={styles.phoneAppBar}>
              <span className={styles.phoneBrand}>
                <span className={styles.phoneLeaf}>
                  <PhoneIcon kind="leaf" />
                </span>
                <span className={styles.phoneWordmark}>FinVerse</span>
              </span>
              <span className={styles.phoneBeatLabel}>AFTERNOON</span>
            </div>
            <div ref={screenRef} className={styles.phoneScreen}>
              <div
                className={`${styles.phoneNetCard} ${styles.demoFlow}`}
                style={flowStyle(0)}
              >
                <p className={styles.phoneNetLabel}>Net worth</p>
                <p className={styles.phoneBig}>
                  {day.netWorth === null ? "—" : <Money value={day.netWorth} />}
                </p>
                <svg
                  className={styles.phoneSpark}
                  width="64"
                  height="34"
                  viewBox="0 0 64 34"
                  fill="none"
                  aria-hidden="true"
                >
                  <polyline
                    points="2,28 14,20 24,24 36,12 46,16 58,4"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M50 3h8v8"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <p
                className={`${styles.phoneSectionTitle} ${styles.demoFlow}`}
                style={flowStyle(120)}
              >
                Real expenses
              </p>
              <ul className={styles.phoneRows}>
                {day.expenses.map((tx, index) => (
                  <li
                    key={tx.name}
                    className={`${styles.phoneExpenseRow} ${styles.demoFlow}`}
                    style={flowStyle(200 + index * 120)}
                  >
                    <span className={styles.phoneRowIcon}>
                      <PhoneIcon kind={EXPENSE_ICONS[index] ?? "bolt"} />
                    </span>
                    <span className={styles.phoneRowName}>
                      {tx.name.replace(" – ", " · ")}
                    </span>
                    <span className={styles.phoneRowAmount}>
                      <Money value={tx.amount} />
                    </span>
                  </li>
                ))}
              </ul>
              <p
                className={`${styles.phoneEyebrow} ${styles.demoFlow}`}
                style={flowStyle(460)}
              >
                GOALS / AFTERNOON
              </p>
              <p
                className={`${styles.phoneTitle} ${styles.demoFlow}`}
                style={flowStyle(540)}
              >
                <Money value={day.goalsSaved} /> of{" "}
                <Money value={day.goalsTarget} />
              </p>
              <p
                className={`${styles.phoneNote} ${styles.demoFlow}`}
                style={flowStyle(620)}
              >
                {percent}% funded across {day.goals.length} goals
              </p>
              <ul className={styles.phoneRows}>
                {day.goals.map((goal, index) => {
                  const share = goal.target > 0 ? goal.saved / goal.target : 0;
                  return (
                    <li
                      key={goal.name}
                      ref={goal.name === trip?.name ? tapRef : undefined}
                      className={`${styles.phoneGoal} ${styles.demoFlow}${
                        tapped && goal.name === trip?.name
                          ? ` ${styles.phoneGoalTapped}`
                          : ""
                      }`}
                      style={flowStyle(700 + index * 140)}
                    >
                      <div className={styles.phoneRow}>
                        <span className={styles.phoneGoalName}>
                          <PhoneIcon kind={GOAL_ICONS[index] ?? "shield"} />
                          {goal.name}
                        </span>
                        <span>{Math.round(share * 100)}%</span>
                      </div>
                      <div className={styles.phoneGoalTrack}>
                        <span
                          className={styles.phoneGoalFill}
                          style={{ "--fill": share } as React.CSSProperties}
                        />
                      </div>
                      <p className={styles.phoneRowSub}>
                        <Money value={goal.saved} /> of{" "}
                        <Money value={goal.target} />
                      </p>
                    </li>
                  );
                })}
              </ul>
              <div
                className={`${styles.phoneReplayRow} ${styles.demoFlow}`}
                style={flowStyle(1150)}
              >
                <button
                  type="button"
                  className={styles.phoneReplay}
                  onClick={() => setEpoch((current) => current + 1)}
                >
                  ↺ Replay
                </button>
              </div>
            </div>
            <div className={styles.phoneHomeBar} aria-hidden="true" />
          </div>
        </div>
        {trip && (
          <div
            className={`${styles.phoneFloatCard} ${styles.phoneFloatGoal} ${styles.demoFlow}${
              tapped ? ` ${styles.phoneFloatPop}` : ""
            }`}
            style={flowStyle(900)}
          >
            <span className={styles.phoneFloatHead}>
              <span className={styles.phoneFloatIcon}>
                <PhoneIcon kind="pin" />
              </span>
              <span className={styles.phoneFloatTitle}>{trip.name}</span>
              <span aria-hidden="true">›</span>
            </span>
            <span className={styles.phoneGoalTrack}>
              <span
                className={styles.phoneGoalFill}
                style={{ "--fill": tripShare } as React.CSSProperties}
              />
            </span>
            <span className={styles.phoneFloatSub}>
              {Math.round(tripShare * 100)}% funded ·{" "}
              {formatINR(trip.saved, true).toLowerCase()} of{" "}
              {formatINR(trip.target, true).toLowerCase()}
            </span>
          </div>
        )}
      </div>
      <figcaption className={styles.phoneCaption}>
        A demo afternoon, built from the guest profile&apos;s real figures — the
        net worth, two real expenses and the real goals.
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
