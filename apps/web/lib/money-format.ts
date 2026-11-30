/**
 * Canonical money formatting (revamp item 3): tabular figures, Indian
 * grouping, ₹ prefix. Compact mode renders ₹1.39L / ₹20.86L Cr style
 * figures for dense tables; full mode for heroes. Day change is the only
 * place green/red appear on numbers — balances are never coloured.
 * Negatives render as −₹950 (minus sign, never red text alone).
 *
 * Pure `.ts` (no JSX) so `.ts` modules — including the dashboard data
 * helper and the loader-less unit tests — can import it without pulling
 * in the `Money` component (lib/money.tsx).
 */
const fullFormats = new Map<string, Intl.NumberFormat>();
const compactFormats = new Map<string, Intl.NumberFormat>();

export function formatINR(value: number, compact = false): string {
  if (!Number.isFinite(value)) return "—";
  if (compact) {
    let formatter = compactFormats.get("INR");
    if (!formatter) {
      formatter = new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        notation: "compact",
        maximumFractionDigits: 2,
      });
      compactFormats.set("INR", formatter);
    }
    return formatter.format(value).replace(/^-/, "−");
  }
  const decimals = Number.isInteger(value) ? 0 : 2;
  const key = `INR:${decimals}`;
  let formatter = fullFormats.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    fullFormats.set(key, formatter);
  }
  return formatter.format(value).replace(/^-/, "−");
}

/** Signed change figure, e.g. +₹1,240 or −₹950. */
export function formatINRChange(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatINR(Math.abs(value))}`;
}
