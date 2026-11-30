"use client";

import { useMemo, useState } from "react";
import {
  cents,
  profileTotals,
  type FinancialProfile,
} from "../../../lib/profile";
import { type Transaction } from "./data";
import { formatINR } from "../../../lib/money";
import { monthlyBalanceHistory, reportedNetWorth } from "./spending-data";

const MASK_KEY = "finverse-mask-figures";

/**
 * Net-worth hero (item 25): your money first, not the market. One hero
 * card — net worth, month change in ₹ and %, a 6-month area sparkline,
 * and a breakdown strip (Cash / Invested / Goals). The eye toggle
 * masks every figure and persists.
 *
 * Money renders through the shared `formatINR` helper (lib/money).
 */
export default function NetWorthHero({
  profile,
  transactions,
  goals,
}: {
  profile: FinancialProfile;
  transactions: Transaction[];
  goals: { saved_amount?: string }[];
}) {
  const [masked, setMasked] = useState(() => {
    if (typeof localStorage === "undefined") return false;
    try {
      return localStorage.getItem(MASK_KEY) === "1";
    } catch {
      // Storage unavailable: masking just stays off for the session.
      return false;
    }
  });
  function toggleMask() {
    setMasked((current) => {
      const next = !current;
      try {
        localStorage.setItem(MASK_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
  }

  const netWorth = reportedNetWorth(profile);
  const history = useMemo(
    () => monthlyBalanceHistory(transactions).slice(-6),
    [transactions],
  );
  const change = useMemo(() => {
    if (history.length < 2) return null;
    const latest = history[history.length - 1]!;
    const previous = history[history.length - 2]!;
    const diff = latest.runningTotal - previous.runningTotal;
    const percent =
      previous.runningTotal !== 0
        ? (diff / Math.abs(previous.runningTotal)) * 100
        : null;
    return { diff, percent };
  }, [history]);

  const cash = cents(profile.current_savings) / 100;
  const invested = profile.already_investing
    ? cents(profile.invested_amount) / 100
    : 0;
  const goalsSaved = goals.reduce(
    (sum, goal) => sum + cents(goal.saved_amount ?? "0") / 100,
    0,
  );
  const breakdown = [
    { label: "Cash", value: cash },
    { label: "Invested", value: invested },
    { label: "Goals", value: goalsSaved },
  ];

  const spark = useMemo(() => {
    if (history.length < 2) return null;
    const values = history.map((row) => row.runningTotal);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const width = 280;
    const height = 64;
    const points = values.map((value, index) => ({
      x: 4 + (index / (values.length - 1)) * (width - 8),
      y: height - 8 - ((value - min) / range) * (height - 16),
    }));
    const line = points
      .map(
        (point, index) =>
          `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
      )
      .join(" ");
    return {
      line,
      area: `${line} L${points[points.length - 1]!.x.toFixed(1)} ${height - 4} L${points[0]!.x.toFixed(1)} ${height - 4} Z`,
      width,
      height,
    };
  }, [history]);

  const show = (value: number, decimals = 0) =>
    masked ? "₹ ••••••" : formatINR(value);

  return (
    <section
      className="dash-panel p-5"
      aria-label="Net worth"
      aria-busy={false}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="finance-panel-title">Net worth</h2>
          <p className="mt-1 text-xs text-dash-muted">
            Reported balances plus investments, minus debt ·{" "}
            {netWorth === null
              ? "Incomplete profile — add your balances to see it"
              : "from your financial profile"}
          </p>
        </div>
        <button
          type="button"
          className="dash-small-button"
          onClick={toggleMask}
          aria-pressed={masked}
          aria-label={masked ? "Show figures" : "Hide figures"}
        >
          {masked ? "Show figures" : "Hide figures"}
        </button>
      </div>
      {netWorth === null ? (
        <p className="mt-4 text-sm text-dash-muted">
          Add your current savings, investments and debt in your financial
          profile to see your net worth here.
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p
              className="font-mono text-4xl font-semibold tabular-nums"
              aria-label={
                masked ? "Net worth hidden" : `Net worth ${formatINR(netWorth)}`
              }
            >
              {show(netWorth, 2)}
            </p>
            <p className="mt-2 text-sm text-dash-muted">
              {change === null
                ? "Month change appears after two months of recorded activity."
                : `${change.diff < 0 ? "−" : change.diff > 0 ? "+" : ""}${show(Math.abs(change.diff))} this month${change.percent === null ? "" : ` (${change.percent < 0 ? "−" : change.percent > 0 ? "+" : ""}${Math.abs(change.percent).toFixed(1)}%)`}`}
            </p>
          </div>
          {spark && (
            <svg
              viewBox={`0 0 ${spark.width} ${spark.height}`}
              preserveAspectRatio="none"
              className="h-16 w-70 max-w-full"
              role="img"
              aria-label="Net worth trend over the last 6 months"
            >
              <path d={spark.area} className="fill-dash-accent/15" />
              <path
                d={spark.line}
                fill="none"
                stroke="var(--color-dash-accent, #2dd4bf)"
                strokeWidth="2"
              />
            </svg>
          )}
        </div>
      )}
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-dash-border pt-4">
        {breakdown.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-xs text-dash-muted">{item.label}</dt>
            <dd className="mt-1 truncate font-mono text-sm font-medium tabular-nums">
              {show(item.value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-dash-muted">
        Savings target this month: {show(profileTotals(profile).target)} ·{" "}
        {masked ? "figures hidden" : "from your profile"}
      </p>
    </section>
  );
}
