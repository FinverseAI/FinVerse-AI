"use client";

/**
 * Forest & Volt token-page demos (Phase 0). All motion here is the system
 * demonstrating itself: reveal (500ms blur-to-sharp, 60ms stagger),
 * count-up (600ms), instant state swap (<=150ms). Reduced motion jumps
 * the count-up straight to its final value.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { usePreferences } from "../../lib/density";

export function ThemeToggleButton() {
  const { theme, toggleTheme } = usePreferences();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="fv-motion-swap inline-flex items-center gap-2 rounded-[var(--fv-radius-pill)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] px-4 py-2 text-sm font-semibold text-[var(--color-fv-ink)]"
    >
      <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
      {theme === "dark" ? "Switch to light" : "Switch to dark"}
    </button>
  );
}

export function RevealDemo() {
  const [round, setRound] = useState(0);
  const cards = [
    { title: "One", body: "+0ms" },
    { title: "Two", body: "+60ms" },
    { title: "Three", body: "+120ms" },
  ];
  return (
    <div>
      <div
        className="grid gap-[var(--fv-space-row)] sm:grid-cols-3"
        key={round}
      >
        {cards.map((card, index) => (
          <div
            key={card.title}
            className="fv-motion-reveal rounded-[var(--fv-radius-card)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-[var(--fv-space-card)]"
            style={{ "--fv-delay": `${index * 60}ms` } as CSSProperties}
          >
            <p className="font-fv-serif text-xl text-[var(--color-fv-ink)]">
              {card.title}
            </p>
            <p className="mt-1 text-sm text-[var(--color-fv-muted)]">
              {card.body}
            </p>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setRound((value) => value + 1)}
        className="fv-motion-swap mt-4 rounded-[var(--fv-radius-pill)] bg-[var(--color-fv-volt)] px-4 py-2 text-sm font-bold text-[#122d28]"
      >
        Replay reveal
      </button>
      <p className="mt-2 text-xs text-[var(--color-fv-muted)]">
        500ms blur-to-sharp + fade-up, staggered 60ms per card.
      </p>
    </div>
  );
}

export function CountUpDemo() {
  const [value, setValue] = useState(0);
  const [running, setRunning] = useState(false);
  const frameRef = useRef<number | null>(null);

  const run = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setValue(100);
      return;
    }
    const start = performance.now();
    setRunning(true);
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 600);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(eased * 100));
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        setRunning(false);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  return (
    <div>
      <p
        aria-live="polite"
        className="font-fv-serif text-[var(--text-fv-section)] text-[var(--color-fv-ink)] tabular-nums"
      >
        {String(value).padStart(3, "0")}
        <span className="text-[var(--color-fv-muted)]"> / 100</span>
      </p>
      <button
        type="button"
        onClick={run}
        disabled={running}
        className="fv-motion-swap mt-4 rounded-[var(--fv-radius-pill)] bg-[var(--color-fv-volt)] px-4 py-2 text-sm font-bold text-[#122d28] disabled:opacity-55"
      >
        {running ? "Counting…" : "Run count-up"}
      </button>
      <p className="mt-2 text-xs text-[var(--color-fv-muted)]">
        600ms ease-out when a value changes or first appears. Reduced motion
        jumps straight to 100.
      </p>
    </div>
  );
}

export function SwapDemo() {
  const [period, setPeriod] = useState<"This month" | "Last month">(
    "This month",
  );
  return (
    <div>
      <div
        role="group"
        aria-label="Period"
        className="inline-flex rounded-[var(--fv-radius-pill)] border border-[var(--color-fv-hairline)] bg-[var(--color-fv-paper)] p-1"
      >
        {(["This month", "Last month"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={period === option}
            onClick={() => setPeriod(option)}
            className="fv-motion-swap rounded-[var(--fv-radius-pill)] px-4 py-2 text-sm font-semibold"
            style={
              period === option
                ? {
                    background: "var(--color-fv-ink)",
                    color: "var(--color-fv-canvas)",
                  }
                : { color: "var(--color-fv-muted)" }
            }
          >
            {option}
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-[var(--color-fv-ink)]">
        Showing <strong>{period}</strong> — the content swaps, the chrome does
        not slide.
      </p>
      <p className="mt-2 text-xs text-[var(--color-fv-muted)]">
        State changes swap in 150ms or less — communicated by content, not by a
        slide.
      </p>
    </div>
  );
}
