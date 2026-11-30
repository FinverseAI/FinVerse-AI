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
 */
export { formatINR, formatINRChange } from "./money-format";

import { formatINR } from "./money-format";

export function Money({
  value,
  compact,
  className,
}: {
  value: number;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {formatINR(value, compact)}
    </span>
  );
}
