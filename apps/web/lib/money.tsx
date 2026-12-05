"use client";

/**
 * Money typography (revamp item 3): one Money component used everywhere.
 * Tabular figures, Indian grouping, ₹ prefix. Compact mode renders
 * ₹1.39L / ₹20.86L Cr style figures for dense tables; full mode for
 * heroes. Day change is the only place green/red appear on numbers —
 * balances are never coloured. Negatives render as −₹950 (minus sign,
 * never red text alone).
 *
 * The formatters live in ./money-format (pure `.ts`) so `.ts` modules
 * can use them without importing this `.tsx` file; they are re-exported
 * here so existing `lib/money` imports keep working.
 *
 * Client component (5 Dec 2026): Money reads the Settings "Money
 * format" preference via `usePreferencesOptional()` — an explicit
 * `compact` prop still wins. Server components keep importing the
 * formatters from `./money-format` directly; only the `Money`
 * component import comes from here.
 */
export { formatINR, formatINRChange } from "./money-format";

import { formatINR } from "./money-format";
import { CountUp } from "../components/fv-money";
import { usePreferencesOptional } from "./density";

/**
 * Opt-in page-open count-up (2 Dec 2026): with `animate`, the figure
 * counts up from ₹0 on mount via the shared CountUp (600ms, instant
 * under reduced motion). Only headline figures pass it — list rows
 * and table cells keep the static render.
 */
export function Money({
  value,
  compact: compactProp,
  className,
  animate,
}: {
  value: number;
  compact?: boolean;
  className?: string;
  animate?: boolean;
}) {
  // An explicit `compact` prop wins; otherwise the Settings "Money
  // format" preference applies (compact → ₹1.39L style). Outside the
  // provider (SSR, tests) the preference is absent and figures stay
  // full — the toggle can never blank a figure.
  const prefs = usePreferencesOptional();
  const compact = compactProp ?? prefs?.moneyFormat === "compact";
  if (animate) {
    return (
      <span
        className={className}
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        <CountUp
          value={value}
          format={(current) => formatINR(current, compact)}
          from={0}
        />
      </span>
    );
  }
  return (
    <span className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {formatINR(value, compact)}
    </span>
  );
}
