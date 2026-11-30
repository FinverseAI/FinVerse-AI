import { normalizeCategory, type Budget, type Transaction } from "./data";
import { Money, formatINR } from "../../../lib/money";
import { dateKey, shiftMonth } from "./spending-data";
import { PanelHeading } from "./ui";

type Insight = {
  id: string;
  title: string;
  /** ₹ at stake (positive = extra spend / projected overshoot). */
  impact: number;
  detail: string;
  actionLabel: string;
  actionHref?: string;
  onAction?: () => void;
};

/**
 * Financial insights feed (item 33): ranked by money impact, each card
 * states the ₹ at stake and offers one working action. Static text
 * chips with no action are gone.
 */
export default function FinanceInsights({
  month,
  today,
  transactions,
  budgets,
  available,
  onManageBudgets,
  emergencyGoalId,
}: {
  month: string;
  today: string;
  transactions: Transaction[];
  budgets: Budget[];
  available: boolean;
  /** Opens the budget editor (dashboard dialog). */
  onManageBudgets?: () => void;
  /** Emergency-fund goal id, for the "move money" action. */
  emergencyGoalId?: string | null;
}) {
  const day = month === today.slice(0, 7) ? Number(today.slice(-2)) : null;
  const previousMonth = shiftMonth(month, -1);
  const totals = new Map<string, number>();
  const previousTotals = new Map<string, number>();
  for (const item of transactions) {
    if (item.amount >= 0 || item.date > today) continue;
    const amount = Math.round(-item.amount * 100) / 100;
    const category = normalizeCategory(item.category);
    if (item.date.startsWith(`${month}-`)) {
      totals.set(category, (totals.get(category) ?? 0) + amount);
    } else if (
      item.date.startsWith(`${previousMonth}-`) &&
      (!day || Number(item.date.slice(-2)) <= day)
    ) {
      previousTotals.set(
        category,
        (previousTotals.get(category) ?? 0) + amount,
      );
    }
  }
  const [year, calendarMonth] = month.split("-").map(Number);
  const days = Number(dateKey(new Date(year!, calendarMonth!, 0)).slice(-2));

  const insights: Insight[] = [];
  // Largest category that grew vs the same days last month.
  let topGrowth: { category: string; diff: number } | null = null;
  for (const [category, amount] of totals) {
    const previous = previousTotals.get(category) ?? 0;
    const diff = amount - previous;
    if (previous > 0 && diff > 0 && (!topGrowth || diff > topGrowth.diff)) {
      topGrowth = { category, diff };
    }
  }
  if (topGrowth) {
    insights.push({
      id: "category-growth",
      title: `${topGrowth.category} is up ${formatINR(topGrowth.diff)} vs last month`,
      impact: topGrowth.diff,
      detail: `You spent ${formatINR(totals.get(topGrowth.category) ?? 0)} on ${topGrowth.category} in the same period last month it was ${formatINR(previousTotals.get(topGrowth.category) ?? 0)}.`,
      actionLabel: `Set a ${topGrowth.category} budget`,
      onAction: onManageBudgets,
    });
  }
  // Food change vs last month.
  const foodNow =
    (totals.get("Food & Dining") ?? 0) + (totals.get("Groceries") ?? 0);
  const foodBefore =
    (previousTotals.get("Food & Dining") ?? 0) +
    (previousTotals.get("Groceries") ?? 0);
  if (foodBefore > 0 && foodNow !== foodBefore) {
    const diff = foodNow - foodBefore;
    const percent = Math.round((Math.abs(diff) / foodBefore) * 100);
    insights.push({
      id: "food-change",
      title:
        diff > 0
          ? `Food spending is ${percent}% higher than last month`
          : `Food spending is ${percent}% lower than last month`,
      impact: Math.abs(diff),
      detail:
        diff > 0
          ? `${formatINR(diff)} extra on food so far — ${formatINR(foodNow)} vs ${formatINR(foodBefore)} in the same period last month.`
          : `${formatINR(-diff)} saved on food so far — ${formatINR(foodNow)} vs ${formatINR(foodBefore)} in the same period last month.`,
      actionLabel: "See the spending breakdown",
      actionHref: "#spending-analysis",
    });
  }
  // Projected budget overshoot at the current pace.
  if (day && day >= 7 && day < days) {
    const projected = budgets
      .filter(
        ({ limit, spent }) =>
          limit > 0 && spent < limit && (spent * days) / day > limit,
      )
      .map((budget) => ({
        budget,
        overshoot: (budget.spent * days) / day - budget.limit,
      }))
      .sort((a, b) => b.overshoot - a.overshoot)[0];
    if (projected) {
      insights.push({
        id: "budget-pace",
        title: `${projected.budget.name} is on pace to overshoot by ${formatINR(projected.overshoot)}`,
        impact: projected.overshoot,
        detail: `At the current pace, ${projected.budget.name} reaches ${formatINR((projected.budget.spent * days) / day!)} against a ${formatINR(projected.budget.limit)} budget.`,
        actionLabel: "Review budgets",
        onAction: onManageBudgets,
      });
    }
  }
  // Move the biggest extra spend to the emergency fund (when the top
  // insight is extra spending and an emergency goal exists).
  if (topGrowth && emergencyGoalId) {
    insights.push({
      id: "move-to-emergency",
      title: `Move ${formatINR(topGrowth.diff)} to your emergency fund instead`,
      impact: topGrowth.diff,
      detail: `That is the same ${formatINR(topGrowth.diff)} ${topGrowth.category} ran over last month — parking it in the emergency fund moves your readiness score, not just your budget.`,
      actionLabel: "Open emergency fund",
      actionHref: `/goals/${encodeURIComponent(emergencyGoalId)}`,
    });
  }
  insights.sort((a, b) => b.impact - a.impact);

  return (
    <section className="dash-panel p-5" aria-label="Financial insights">
      <PanelHeading icon="bulb" title="Financial insights" />
      {!available ? (
        <p className="mt-3 text-sm text-dash-muted">
          Insights appear when your recorded activity loads.
        </p>
      ) : insights.length === 0 ? (
        <p className="mt-3 text-sm text-dash-muted">
          Nothing stands out this month — no category is up on last month and no
          budget is on pace to overshoot. Record an expense to see insights
          here.
        </p>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {insights.map((insight) => (
            <li
              key={insight.id}
              className="surface-inset flex flex-col gap-2 border p-3 text-sm"
            >
              <p className="font-medium text-dash-text">{insight.title}</p>
              <p className="text-xs leading-5 text-dash-muted">
                {insight.detail}
              </p>
              <p className="font-mono text-xs text-dash-muted">
                {<Money value={insight.impact} />} at stake
              </p>
              {insight.actionHref ? (
                <a
                  className="dash-small-button mt-auto self-start"
                  href={insight.actionHref}
                >
                  {insight.actionLabel}
                </a>
              ) : insight.onAction ? (
                <button
                  type="button"
                  className="dash-small-button mt-auto self-start"
                  onClick={insight.onAction}
                >
                  {insight.actionLabel}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
