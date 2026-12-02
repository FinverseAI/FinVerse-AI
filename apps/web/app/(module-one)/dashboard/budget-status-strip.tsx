"use client";

import { formatMoney } from "../../../lib/market";
import { PanelHeading, ProgressBar } from "./ui";
import type { Budget, Tone } from "./data";

const money = (value: number) => formatMoney(value, "INR", 2);

/**
 * A2 restore (2 Dec 2026): budget status at a glance — every category's
 * spent vs limit in one place. The old dashboard BudgetCard (in the
 * dead planning-cards.tsx) showed this; the 1 Dec restructure removed
 * the full Goals manager and nothing replaced the budget-status
 * content — /planning shows the amounts table only, the dashboard only
 * the over-budget categories. This strip reuses the same
 * budgetsWithSpending figures the dashboard already computes for the
 * selected month, and the same rendering (total row + per-category
 * bars with Over budget / Fully used / Watch / On track).
 */
export default function BudgetStatusStrip({
  budgets,
  month,
  onManage,
}: {
  budgets: Budget[];
  month: string;
  onManage: () => void;
}) {
  const monthLabel = new Date(`${month}-01T12:00:00`).toLocaleDateString(
    "en-IN",
    { month: "long", year: "numeric" },
  );
  // The header total counts budgeted categories only: the month's
  // overall spend also includes categories with no budget, so mixing
  // it in would flag "over budget" when the budgeted categories are
  // fine. Per-category rows use the same budgeted spent figures.
  const totalLimit = budgets.reduce(
    (sum, budget) => sum + Math.round(budget.limit * 100),
    0,
  );
  const totalSpent = budgets.reduce(
    (sum, budget) => sum + Math.round(budget.spent * 100),
    0,
  );
  return (
    <section
      id="budget-status"
      data-fv-card="Budget status"
      className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink sm:p-6"
      aria-label={`Budget status for ${monthLabel}`}
    >
      <PanelHeading icon="target" title="Budget status">
        <button type="button" className="dash-small-button" onClick={onManage}>
          Manage budgets
        </button>
      </PanelHeading>
      <p className="mt-3 text-xs leading-5 text-fv-muted">
        Spending in {monthLabel} against each category budget.
      </p>
      {totalLimit > 0 && (
        <div className="surface-inset mt-4 space-y-2 border p-3">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span>Monthly category budget</span>
            <span>
              {money(totalSpent / 100)} of {money(totalLimit / 100)}
            </span>
          </div>
          <ProgressBar
            value={(totalSpent / totalLimit) * 100}
            label="Monthly category budget used"
            tone={totalSpent > totalLimit ? "red" : "blue"}
          />
          <p className="text-xs text-fv-muted">
            {money(Math.abs(totalLimit - totalSpent) / 100)}{" "}
            {totalSpent > totalLimit
              ? "over the monthly budget"
              : "remaining in the monthly budget"}
          </p>
        </div>
      )}
      {!budgets.length && (
        <p className="mt-4 text-xs text-fv-muted">
          No category budgets have been set.
        </p>
      )}
      <ul className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {budgets.map((budget) => {
          const percent =
            budget.limit > 0 ? (budget.spent / budget.limit) * 100 : 0;
          const tone: Tone =
            percent >= 100 ? "red" : percent >= 90 ? "warning" : "muted";
          const status =
            percent > 100
              ? "Over budget"
              : percent === 100
                ? "Fully used"
                : percent >= 90
                  ? "Watch"
                  : "On track";
          return (
            <li key={budget.name}>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs">
                <span>{budget.name}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-fv-muted">
                    {money(budget.spent)} / {money(budget.limit)}
                  </span>
                  <span data-tone={tone} className="font-mono text-xs">
                    {status}
                  </span>
                </div>
              </div>
              <ProgressBar
                value={percent}
                label={`${budget.name} budget used`}
                tone={tone}
              />
              <p className="mt-1.5 font-mono text-xs text-fv-muted">
                {money(Math.abs(budget.limit - budget.spent))}{" "}
                {percent > 100 ? "over budget" : "left to spend"}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
