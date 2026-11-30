"use client";

/**
 * Phase 1 — Forest & Volt shell: the Poulo sync pattern. Loading is a
 * thin progress bar + a `Syncing 000–100` monospace counter with a
 * small line-art ₹ coin — never a spinner. `SyncScreen` is the full
 * page state; `SyncStrip` is the inline strip the shell uses where a
 * banner used to say "Still loading…". Both loop the counter while
 * the work is unfinished; reduced-motion users get a static bar and
 * the word "Syncing" with no counting.
 */
import { useEffect, useState } from "react";

/** Line-art ₹ coin: a stroked circle with a stroked ₹ glyph. */
export function RupeeCoin({ className = "size-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="16"
        cy="16"
        r="14.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <text
        x="16"
        y="21.5"
        textAnchor="middle"
        fontSize="15"
        fontFamily="Manrope, system-ui, sans-serif"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
      >
        ₹
      </text>
    </svg>
  );
}

function useReducedMotion(): boolean {
  // Lazy initializer (the repo's no-setState-in-effect pattern): read
  // once on mount; the sync counter is a loading indicator, not a
  // live preference.
  const [reduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  return reduced;
}

/**
 * The 000–100 counter. Loops while `active`; reduced-motion users get
 * `reduced: true` and render a static "Syncing…" instead of counting.
 * `durationMs` is one full sweep.
 */
export function useSyncCounter(
  active: boolean,
  durationMs = 2000,
): { count: number; progress: number; reduced: boolean } {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!active || reduced) return;
    let start = 0;
    let raf = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const elapsed = (now - start) % durationMs;
      setCount(Math.floor((elapsed / durationMs) * 101));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, durationMs, reduced]);
  return { count, progress: count / 100, reduced };
}

function SyncBar({ progress }: { progress: number }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(progress * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Sync progress"
      className="h-0.5 w-full overflow-hidden rounded-full bg-fv-hairline"
    >
      <div
        className="h-full rounded-full bg-fv-volt transition-[width] duration-150 ease-out"
        style={{ width: `${Math.round(progress * 100)}%` }}
      />
    </div>
  );
}

export function SyncScreen({
  label = "Syncing your money",
  detail,
}: {
  label?: string;
  detail?: string;
}) {
  const { count, progress, reduced } = useSyncCounter(true);
  return (
    <div
      role="status"
      aria-label={`${label}, syncing`}
      className="grid min-h-[60vh] place-items-center px-4"
    >
      <div className="w-full max-w-sm text-center">
        <RupeeCoin className="mx-auto size-12 text-fv-ink" />
        <p className="mt-5 font-mono text-sm font-semibold tracking-[0.2em] text-fv-ink tabular-nums">
          {reduced ? "Syncing…" : `Syncing ${String(count).padStart(3, "0")}`}
        </p>
        <div className="mt-3">
          <SyncBar progress={reduced ? 1 : progress} />
        </div>
        <p className="mt-4 text-sm text-fv-muted">{label}</p>
        {detail && <p className="mt-1 text-xs text-fv-muted">{detail}</p>}
      </div>
    </div>
  );
}

/** Inline strip: coin + counter + bar + label, for banners and rails. */
export function SyncStrip({
  label,
  detail,
}: {
  label: string;
  detail?: string;
}) {
  const { count, progress, reduced } = useSyncCounter(true);
  return (
    <div
      role="status"
      aria-label={`Loading: ${label}`}
      className="flex items-center gap-3 border-b border-fv-hairline bg-fv-paper px-4 py-2"
    >
      <RupeeCoin className="size-5 shrink-0 text-fv-ink" />
      <span className="shrink-0 font-mono text-xs font-semibold tracking-[0.15em] text-fv-ink tabular-nums">
        {reduced ? "Syncing…" : `Syncing ${String(count).padStart(3, "0")}`}
      </span>
      <span className="hidden min-w-24 flex-1 sm:block">
        <SyncBar progress={reduced ? 1 : progress} />
      </span>
      <span className="min-w-0 truncate text-xs text-fv-muted">
        {label}
        {detail ? ` — ${detail}` : ""}
      </span>
    </div>
  );
}
