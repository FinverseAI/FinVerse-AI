"use client";

import { useMemo } from "react";
import { profileTotals, type FinancialProfile } from "../../../lib/profile";
import { type Transaction } from "./data";
import { Money, formatINR } from "../../../lib/money";
import { monthlyCashFlow, planVsActual } from "./spending-data";

/**
 * Cash-flow strip (item 26): one flow, not three giant percentages.
 * Income → Expenses → Savings as a single bar sized by amount, with
 * actual vs target under each segment and a "left to spend" figure.
 * Percentages are small captions, never the headline.
 */
export default function CashFlowStrip({
  profile,
  transactions,
  month,
}: {
  profile: FinancialProfile;
  transactions: Transaction[];
  month: string;
}) {
  const flow = useMemo(
    () => monthlyCashFlow(transactions, month),
    [transactions, month],
  );
  const plan = useMemo(() => profileTotals(profile), [profile]);
  const versus = useMemo(
    () => planVsActual(profile, transactions, month),
    [profile, transactions, month],
  );
  const monthLabel = new Date(`${month}-01T12:00:00`).toLocaleDateString(
    "en-IN",
    { month: "long", year: "numeric" },
  );
  const income = Math.max(0, flow.income);
  const expenses = Math.max(0, flow.expenses);
  const savings = Math.max(0, flow.net);
  const expenseShare = income > 0 ? (expenses / income) * 100 : 0;
  const savingsShare = income > 0 ? (savings / income) * 100 : 0;
  const segments = [
    {
      label: "Income",
      actual: flow.income,
      target: plan.income,
      caption: `Target ${formatINR(plan.income)}`,
    },
    {
      label: "Expenses",
      actual: flow.expenses,
      target: plan.expenses,
      caption: `Planned ${formatINR(plan.expenses)} · ${income > 0 ? `${((flow.expenses / income) * 100).toFixed(0)}% of income` : "no income recorded"}`,
    },
    {
      label: "Savings",
      actual: flow.net,
      target: plan.target,
      caption: `Target ${formatINR(plan.target)} · ${income > 0 ? `${((flow.net / income) * 100).toFixed(0)}% of income` : "no income recorded"}`,
    },
  ];

  return (
    <section className="dash-panel p-5" aria-label={`Cash flow, ${monthLabel}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="finance-panel-title">Cash flow · {monthLabel}</h2>
        <p className="text-sm text-dash-muted">
          Left to spend:{" "}
          <strong className="font-mono font-medium text-dash-text">
            {<Money value={Math.max(0, versus.surplus.actual)} />}
          </strong>{" "}
          <span className="text-xs">(income − expenses − savings target)</span>
        </p>
      </div>
      {flow.count === 0 ? (
        <p className="mt-4 text-sm text-dash-muted">
          No transactions recorded in {monthLabel} yet — add your first expense
          or income to see the flow.
        </p>
      ) : (
        <>
          <div
            className="mt-4 flex h-9 w-full overflow-hidden rounded-lg border border-dash-border"
            role="img"
            aria-label={`Income ${formatINR(flow.income)}, expenses ${formatINR(flow.expenses)}, savings ${formatINR(flow.net)} in ${monthLabel}`}
          >
            <div
              className="h-full bg-dash-blue/60"
              style={{ width: `${Math.max(0, expenseShare)}%` }}
              title={`Expenses ${formatINR(flow.expenses)}`}
            />
            <div
              className="h-full bg-dash-accent/70"
              style={{ width: `${Math.max(0, savingsShare)}%` }}
              title={`Savings ${formatINR(flow.net)}`}
            />
            <div
              className="h-full flex-1 bg-dash-surface"
              title="Unspent income"
            />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {segments.map((segment) => (
              <div key={segment.label} className="min-w-0">
                <p className="text-xs text-dash-muted">{segment.label}</p>
                <p className="mt-1 font-mono text-lg font-medium tabular-nums">
                  {<Money value={segment.actual} />}
                </p>
                <p className="mt-1 text-xs text-dash-muted">
                  {segment.caption}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
