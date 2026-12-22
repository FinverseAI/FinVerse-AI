"use client";

/**
 * Phase 3 — shared Forest & Volt money components (plan v1.0 §5/§6).
 * One home for the pieces every money page reuses: numbered section
 * headers, the month pill row, proof strips, liquid gauges, rings,
 * count-up numerals and the white-pill segmented control. All colours
 * come from the --fv-* tokens in globals.css — no new tokens here.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Mono eyebrow label, e.g. `BILLS DUE` / `GOAL · EMERGENCY FUND`. */
export function FvEyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-on-canvas-muted uppercase">
      {children}
    </p>
  );
}

/**
 * Decocode numbered section header: `01 / MONEY IN & OUT` with a
 * hairline underneath. The number is the index, the title is the job.
 */
export function FvSectionHeader({
  num,
  title,
  sub,
  id,
  cardTitle,
}: {
  num: string;
  title: string;
  sub?: string;
  id?: string;
  // Per-page customization (2 Dec 2026): when set, the header root is
  // a customizable "section" card — hiding it hides the whole section
  // (header + the content block that follows it).
  cardTitle?: string;
}) {
  return (
    <div
      id={id}
      className="scroll-mt-32"
      data-fv-card={cardTitle}
      data-fv-card-sibling={cardTitle ? "true" : undefined}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-sm font-semibold text-on-canvas-muted">
          {num}
        </span>
        <span aria-hidden="true" className="text-on-canvas-muted">
          /
        </span>
        <h2 className="font-fv-serif text-fv-section text-on-canvas">
          {title}
        </h2>
        {sub && <span className="text-sm text-on-canvas-muted">{sub}</span>}
      </div>
      <div className="mt-3 border-t border-fv-hairline" aria-hidden="true" />
    </div>
  );
}

/** The universal period control: one pill per month (Nov, Oct, Sep…). */
export function MonthPills({
  months,
  month,
  onMonth,
  currentMonth,
}: {
  months: { key: string; name: string }[];
  month: string;
  onMonth: (month: string) => void;
  currentMonth?: string;
}) {
  return (
    <div
      className="month-pills flex flex-wrap gap-1.5"
      role="group"
      aria-label="Select a month"
    >
      {months.map((point) => {
        const active = point.key === month;
        return (
          <button
            key={point.key}
            type="button"
            aria-pressed={active}
            aria-current={
              currentMonth !== undefined && point.key === currentMonth
                ? "date"
                : undefined
            }
            onClick={() => onMonth(point.key)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
              active
                ? "fv-on-volt bg-fv-volt"
                : "border border-fv-hairline bg-fv-paper text-fv-ink hover:bg-fv-sage/40"
            }`}
          >
            {point.name.slice(0, 3)}
          </button>
        );
      })}
    </div>
  );
}

/** White-pill segmented control (All / Income / Expense / Invested…). */
export function FvSegmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      // Week 9: at 320 px the pills scroll inside the control instead of
      // pushing the page sideways (WCAG 1.4.10 reflow).
      className="inline-flex max-w-full overflow-x-auto rounded-full border border-fv-hairline bg-fv-paper p-1"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors ${
              active
                ? "bg-fv-ink text-fv-canvas"
                : "text-fv-muted hover:text-fv-ink"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Decocode proof strip: big serif numerals, mono labels. All values
    share one size (text-4xl): a stat value is a stat value, so counts
    and money read the same in one strip. (A count-only split to
    text-2xl was tried 3 Dec 2026 and rejected — the smaller counts
    looked weak and empty against the money figures.) */
export function ProofStrip({
  items,
}: {
  items: {
    label: string;
    value: string;
    sub?: string;
    tone?: "ink" | "loss" | "gain";
  }[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
            {item.label}
          </dt>
          <dd
            className={`mt-2 font-fv-serif text-4xl leading-none tabular-nums max-[359px]:text-[1.6rem] ${
              item.tone === "loss"
                ? "text-fv-loss"
                : item.tone === "gain"
                  ? "text-fv-gain"
                  : "text-fv-ink"
            }`}
          >
            {item.value}
          </dd>
          {item.sub && (
            <dd className="mt-2 text-xs leading-5 text-fv-muted">{item.sub}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

/** A flat FV card: paper surface, hairline border, 22px radius. */
export function FvCard({
  children,
  className = "",
  ariaLabel,
}: {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <section
      aria-label={ariaLabel}
      className={`rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink sm:p-6 ${className}`}
    >
      {children}
    </section>
  );
}

/** Ghost button (Cancel / secondary) in the FvDialog template. */
export function FvGhostButton({
  children,
  onClick,
  disabled = false,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-11 items-center justify-center rounded-full border border-fv-hairline bg-transparent px-5 py-2.5 text-sm font-semibold text-fv-ink transition-colors hover:bg-fv-sage/40 ${className}`}
    >
      {children}
    </button>
  );
}

/** The one volt primary per screen/dialog (DESIGN.md: volt is a surface). */
export function FvVoltButton({
  children,
  onClick,
  disabled = false,
  type = "button",
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`fv-on-volt inline-flex min-h-11 items-center justify-center rounded-full bg-fv-volt px-5 py-2.5 text-sm font-bold transition-colors hover:brightness-95 ${className}`}
    >
      {children}
    </button>
  );
}

/** Count-up numeral (600ms ease-out; instant under reduced motion).
 * Without `from` it behaves as before (starts at the value, animates
 * only when the value changes). With `from` (e.g. 0) it counts up
 * from that value on mount — the page-open animation (2 Dec 2026):
 * headline figures count in when the page opens. Tabular figures, so
 * the width stays stable while the digits run. */
export function CountUp({
  value,
  format,
  from,
}: {
  value: number;
  format: (value: number) => string;
  from?: number;
}) {
  const node = useRef<HTMLSpanElement>(null);
  const shown = useRef(from ?? value);
  const [initialText] = useState(() => format(from ?? value));
  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const fromValue = shown.current;
    if (
      fromValue === value ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      shown.current = value;
      element.textContent = format(value);
      return;
    }
    const start = performance.now();
    let frame: number;
    function draw(now: number) {
      const progress = Math.min(1, (now - start) / 600);
      const eased = 1 - (1 - progress) ** 3;
      shown.current =
        progress === 1 ? value : fromValue + (value - fromValue) * eased;
      element!.textContent = format(shown.current);
      if (progress < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [value, format]);
  return (
    <span className="fv-money" aria-label={format(value)} ref={node}>
      {initialText}
    </span>
  );
}

/**
 * Liquid-fill gauge (Poulo): a circle that fills like water to the
 * goal's percent, with a wave crest. The crest is a static SVG wave
 * positioned at the fill line — no animation beyond the fill itself.
 */
export function LiquidGauge({
  percent,
  label,
  size = 120,
}: {
  percent: number;
  label: string;
  size?: number;
}) {
  const clamped = Math.min(100, Math.max(0, percent));
  const fillHeight = (clamped / 100) * size;
  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-full border border-fv-hairline"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label}: ${Math.floor(clamped)}% funded`}
    >
      <div
        className="absolute inset-x-0 bottom-0 bg-fv-volt/70"
        style={{ height: fillHeight }}
      >
        <svg
          viewBox="0 0 120 12"
          preserveAspectRatio="none"
          className="absolute -top-3 left-0 h-3 w-full"
          aria-hidden="true"
        >
          <path
            d="M0 6 Q 15 0 30 6 T 60 6 T 90 6 T 120 6 V12 H0 Z"
            fill="var(--color-fv-volt)"
            opacity="0.7"
          />
        </svg>
      </div>
      <div className="absolute inset-0 grid place-items-center">
        <span className="font-fv-serif text-2xl font-bold text-fv-ink tabular-nums">
          {Math.floor(clamped)}%
        </span>
      </div>
    </div>
  );
}

/** Progress ring with the value in the middle (readiness / goals). */
export function FvRing({
  value,
  size = 168,
  stroke = 12,
  label,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label: string;
  children?: ReactNode;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      className="relative inline-grid place-items-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-fv-hairline)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-fv-volt)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

/**
 * Manifesto fill (super.money): the insight text fills ink word by
 * word as it scrolls through the viewport; below the fold it rests at
 * full ink so content is never hidden behind the effect.
 */
export function ManifestoText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [progress, setProgress] = useState(1);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = element.getBoundingClientRect();
      const viewport = window.innerHeight || 1;
      // 0 when the paragraph's top enters the bottom of the viewport,
      // 1 once its middle passes the viewport's middle.
      const raw = (viewport - rect.top) / (viewport * 0.5 + rect.height * 0.5);
      setProgress(Math.min(1, Math.max(0, raw)));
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
  }, []);
  const words = text.split(" ");
  return (
    <p ref={ref} className="text-lg leading-8 font-medium">
      {words.map((word, index) => {
        const filled = progress >= (index + 1) / words.length;
        return (
          <span
            key={`${word}-${index}`}
            className={filled ? "text-fv-ink" : "text-fv-muted"}
          >
            {word}{" "}
          </span>
        );
      })}
    </p>
  );
}
