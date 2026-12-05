"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { formatMoney, todayIst } from "../../../lib/market";
import { goalMilestones, isGoalComplete } from "../../../lib/goal-milestones";
import { spendingPace } from "../../../lib/spending-pace";
import {
  cents,
  netWorth,
  type FinancialGoal,
  type FinancialProfile,
} from "../../../lib/profile";
import { type Transaction } from "./data";
import SummaryCards from "./summary-cards";
import { monthNames, trackerData } from "./tracker-data";
import { activityRequest } from "./use-activity";
import { Icon } from "./ui";
import { monthlyCashFlow, shiftMonth } from "./spending-data";
import { CountUp, FvEyebrow, MonthPills } from "../../../components/fv-money";
import styles from "./tracker-overview.module.css";

type Tracker = ReturnType<typeof trackerData>;
const numberFormat = new Intl.NumberFormat("en-IN");
const percent = (value: number) => `${value.toFixed(1)}%`;
const money = (value: number) => formatMoney(value, "INR", 2);
const chartWidth = 660;
const chartHeight = 220;
const x = (index: number) => ((index + 0.5) / 12) * chartWidth;
const scopeLabel = (month: string) =>
  `${monthNames[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
const fill = (value: number | null) =>
  `${Math.min(100, Math.max(0, value ?? 0))}%`;

// Invert the same cubic Bézier used by the CSS animations.
function ease(progress: number) {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 12; i++) {
    const t = (low + high) / 2;
    const u = 1 - t;
    const time = 3 * u * u * t * 0.22 + 3 * u * t * t * 0.36 + t ** 3;
    if (time < progress) low = t;
    else high = t;
  }
  return 1 - (1 - (low + high) / 2) ** 3;
}

function AnimatedNumber({
  value,
  format,
  from,
}: {
  value: number;
  format: (value: number) => string;
  // Page-open count-up (2 Dec 2026): with `from` (e.g. 0) the number
  // counts up from that value on mount, like the shared CountUp.
  // Without it, it behaves as before (animates only on change).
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
      const progress = Math.min(1, (now - start) / 200);
      shown.current =
        progress === 1
          ? value
          : fromValue + (value - fromValue) * ease(progress);
      element!.textContent = format(shown.current);
      if (progress < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [value, format]);
  return (
    <span className={styles.mono} aria-label={format(value)} ref={node}>
      {initialText}
    </span>
  );
}

const integer = (value: number) => numberFormat.format(Math.round(value));
const changeLabel = (value: number) =>
  `${value < 0 ? "−" : value > 0 ? "+" : ""}${Math.abs(value).toFixed(2)}%`;

function TopSpending({
  data,
  month,
  available,
  previousExpenses,
  previousMonth,
}: {
  data: Tracker;
  month: string;
  available: boolean;
  /** A3 restore (2 Dec 2026): the previous month's total expenses, for
      the "Vs previous period" line — computed from the same
      transactions the current month's groups come from. */
  previousExpenses: number;
  previousMonth: string;
}) {
  const total = data.groups.reduce((sum, group) => sum + group.total, 0);
  const top = [...data.groups]
    .filter(({ total: groupTotal }) => groupTotal > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 3);
  const hasExpenses = available && top.length > 0;
  const previousLabel =
    monthNames[Number(previousMonth.slice(5)) - 1] ?? previousMonth;
  const delta =
    previousExpenses > 0
      ? ((total - previousExpenses) / previousExpenses) * 100
      : null;
  return (
    <section
      id="top-spending-card"
      data-fv-card="Top spending"
      className={`${styles.panel} ${styles.topSpending}`}
      aria-labelledby="top-spending"
    >
      <div className={styles.panelHeading}>
        <div>
          <h2 id="top-spending">Top spending</h2>
          <p>{scopeLabel(month)}</p>
        </div>
      </div>
      {available && !hasExpenses && (
        <p className={styles.inlineNotice}>
          No expenses recorded for this month.
        </p>
      )}
      {hasExpenses && (
        <>
          <ul className={styles.topSpendingList}>
            {top.map(({ label, total: groupTotal }) => (
              <li
                key={label}
                aria-label={`${label}: ${money(groupTotal)} — ${Math.round(
                  (groupTotal / total) * 100,
                )}% of spending`}
              >
                <div className={styles.topSpendingRow}>
                  <span>{label}</span>
                  <strong>
                    <AnimatedNumber
                      value={groupTotal}
                      format={money}
                      from={0}
                    />
                  </strong>
                </div>
                <div className={styles.topSpendingTrack} aria-hidden="true">
                  <span style={{ width: `${(groupTotal / total) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {previousExpenses > 0 && delta !== null ? (
            <p
              className={styles.topSpendingCompare}
              aria-label={`Versus previous period: ${money(previousExpenses)} in ${previousLabel}, ${changeLabel(delta)}`}
            >
              Vs {previousLabel}: {money(previousExpenses)} ·{" "}
              {changeLabel(delta)}
            </p>
          ) : (
            <p className={styles.topSpendingCompare}>
              No expenses in the prior month.
            </p>
          )}
          <a className={styles.topSpendingLink} href="#expense-breakdown">
            View breakdown →
          </a>
        </>
      )}
    </section>
  );
}

function SpendingPace({
  data,
  month,
  available,
}: {
  data: Tracker;
  month: string;
  available: boolean;
}) {
  // Spent so far is the groups' total (the same sum Top spending and
  // the Expense metric read); the budget is the month's expense target
  // the dashboard already shows — the plan's number, not the sum of
  // the per-category limits.
  const spent = data.groups.reduce((sum, group) => sum + group.total, 0);
  const budget =
    data.metrics.find((metric) => metric.label === "Expense")?.target ?? 0;
  const pace = spendingPace({
    spent,
    budget,
    month,
    today: todayIst(),
  });
  const projectedRatio =
    pace.projected !== null && budget > 0 ? pace.projected / budget : null;
  return (
    <section
      id="spending-pace-card"
      data-fv-card="Spending pace"
      className={`${styles.panel} ${styles.pacePanel}`}
      aria-labelledby="spending-pace"
    >
      <div className={styles.panelHeading}>
        <div>
          <h2 id="spending-pace">Spending pace</h2>
          <p>
            {scopeLabel(month)}
            {pace.state === "current"
              ? ` · ${pace.daysElapsed} of ${pace.daysInMonth} days in`
              : pace.state === "past"
                ? " · month complete"
                : " · not started yet"}
          </p>
        </div>
      </div>
      {!available ? (
        <p className={styles.inlineNotice}>
          Pace appears once this month&rsquo;s activity loads.
        </p>
      ) : pace.state === "future" ? (
        <p className={styles.inlineNotice}>
          {scopeLabel(month)} hasn&rsquo;t started — the pace appears once
          spending is recorded.
        </p>
      ) : (
        <>
          <dl className={styles.paceStats}>
            <div>
              <dt>Spent so far</dt>
              <dd>
                <AnimatedNumber value={spent} format={money} from={0} />
              </dd>
            </div>
            <div>
              <dt>Daily pace</dt>
              <dd>
                {pace.dailyPace === null ? (
                  "–"
                ) : (
                  <>
                    <AnimatedNumber
                      value={pace.dailyPace}
                      format={money}
                      from={0}
                    />
                    <span className={styles.paceUnit}> / day</span>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>
                {pace.state === "past" ? "Month-end total" : "Projected total"}
              </dt>
              <dd>
                {pace.projected === null ? (
                  "–"
                ) : (
                  <AnimatedNumber
                    value={pace.projected}
                    format={money}
                    from={0}
                  />
                )}
              </dd>
            </div>
            <div>
              <dt>Budget</dt>
              <dd>
                <AnimatedNumber value={budget} format={money} from={0} />
              </dd>
            </div>
          </dl>
          <div
            className={styles.paceTrack}
            role="img"
            aria-label={`Spent ${money(spent)} of a ${money(budget)} budget${pace.projected !== null ? `, projected ${money(pace.projected)}` : ""}`}
          >
            <span
              className={styles.paceSpent}
              style={{
                width: `${Math.min(100, (spent / (budget || 1)) * 100)}%`,
              }}
            />
            {projectedRatio !== null && (
              <i
                className={styles.paceProjected}
                style={{ left: `${Math.min(100, projectedRatio * 100)}%` }}
                aria-hidden="true"
              />
            )}
          </div>
          <p className={styles.paceVerdict}>
            {pace.overBudget === null ? (
              "No projection yet."
            ) : pace.state === "past" ? (
              pace.overBudget > 0 ? (
                <>
                  Month ended{" "}
                  <strong>{money(pace.overBudget)} over budget</strong>.
                </>
              ) : (
                <>
                  Month ended{" "}
                  <strong>{money(-pace.overBudget)} under budget</strong>.
                </>
              )
            ) : pace.overBudget > 0 ? (
              <>
                Is pace pe budget{" "}
                <strong>{money(pace.overBudget)} se cross hoga</strong>.
              </>
            ) : (
              <>
                Is pace pe{" "}
                <strong>{money(-pace.overBudget)} under budget rahega</strong>.
              </>
            )}
          </p>
          {pace.state === "current" && pace.daysElapsed < 7 && (
            <p className={styles.paceNote}>
              Only {pace.daysElapsed} day
              {pace.daysElapsed === 1 ? "" : "s"} in — the projection settles as
              the month fills in.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function BalanceDevelopment({
  data,
  month,
  onMonth,
  available,
}: {
  data: Tracker;
  month: string;
  onMonth: (month: string) => void;
  available: boolean;
}) {
  const [mode, setMode] = useState<"net" | "gross">("net");
  const [hover, setHover] = useState<number | null>(null);
  const active = Number(month.slice(5)) - 1;
  const selected = hover ?? active;
  const target = mode === "net" ? data.netTarget : data.grossTarget;
  const values = data.months.map((point) => (available ? point[mode] : null));
  const extent = [
    0,
    target,
    ...values.filter((value): value is number => value !== null),
  ];
  const min = Math.min(...extent);
  const max = Math.max(...extent);
  const step = (max - min) / 3;
  const y = (value: number) =>
    18 + ((max - value) / (max - min || 1)) * (chartHeight - 36);
  const path = values
    .map((value, index) =>
      value === null
        ? ""
        : `${index && values[index - 1] !== null ? "L" : "M"}${x(index)} ${y(value)}`,
    )
    .join(" ");
  const highlights = [
    { label: "Highest income", item: data.highestIncome, icon: "plus" },
    { label: "Highest spending", item: data.highestExpense, icon: "card" },
  ] as const;
  return (
    <section
      className={`${styles.panel} ${styles.balancePanel}`}
      aria-labelledby="balance-development"
      id="money-in-out"
      data-fv-card="Balance development"
      data-fv-section="Money in & out"
    >
      <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
        01 / Money in &amp; out
      </p>
      <div className={`${styles.panelHeading} mt-2`}>
        <div>
          <h2 id="balance-development">Balance development</h2>
          <p>
            {mode === "net" ? "Income less expenses" : "Income before expenses"}{" "}
            · {month.slice(0, 4)}
          </p>
        </div>
        <div className={styles.highlights}>
          {highlights.map(({ label, item, icon }) => (
            <div className={styles.highlight} key={label}>
              <Icon name={icon} />
              {available && item && (
                <AnimatedNumber
                  value={Math.abs(item.amount)}
                  format={money}
                  from={0}
                />
              )}
              <div>
                <p>{label}</p>
                <strong>
                  {available ? (item?.name ?? "No recorded entry") : "–"}
                </strong>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className={styles.chartLegend} aria-hidden="true">
        <span>Recorded</span>
        <span>Monthly plan</span>
      </div>
      <div className={styles.chartFrame}>
        <div className={styles.axis} aria-hidden="true">
          {[0, 1, 2, 3].map((tick) => (
            <span key={tick}>
              {step || tick === 3
                ? formatMoney(Math.round(max - tick * step), "INR", 0)
                : ""}
            </span>
          ))}
        </div>
        <div className={styles.chart}>
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {[18, 79.33, 140.67, 202].map((position) => (
              <path
                key={position}
                d={`M0 ${position} H${chartWidth}`}
                className={styles.gridline}
              />
            ))}
            {data.months.map(({ key }, index) => (
              <path
                key={key}
                d={`M${x(index)} 18V202`}
                className={styles.verticalGrid}
              />
            ))}
            <path d={`M${x(selected)} 18V202`} className={styles.chartGuide} />
            <g key={`${month}-${mode}-${available}`} className={styles.redraw}>
              <path
                d={`M${x(0)} ${y(target)} H${x(11)}`}
                className={styles.targetLine}
              />
              <path d={path} className={styles.recordedLine} />
              {values.map(
                (value, i) =>
                  value !== null && (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(value)}
                      r={i === selected ? 4.5 : 2.4}
                      className={styles.chartDot}
                    />
                  ),
              )}
            </g>
          </svg>
          <div
            className={styles.chartControls}
            onMouseLeave={() => setHover(null)}
          >
            {data.months.map((point, index) => (
              <button
                type="button"
                key={point.key}
                aria-label={`${point.name}: ${point[mode] === null || !available ? "no recorded activity" : money(point[mode])}. Monthly plan ${money(target)}.`}
                aria-pressed={index === active}
                onMouseEnter={() => setHover(index)}
                onFocus={() => setHover(index)}
                onBlur={() => setHover(null)}
                onClick={() => {
                  onMonth(point.key);
                  setHover(index);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setHover(null);
                }}
              >
                <span>{point.name.slice(0, 3)}</span>
              </button>
            ))}
          </div>
          {hover !== null && (
            <div
              className={styles.tooltip}
              aria-hidden="true"
              style={{
                left: `clamp(0px, ${((hover + 0.5) / 12) * 100}% - 74px, calc(100% - 148px))`,
                ...(values[hover] != null && {
                  top: `clamp(0rem, ${(y(values[hover]) / chartHeight) * 100}% - 2.2rem, 72%)`,
                }),
              }}
            >
              <strong>{data.months[hover]?.name}</strong>
              <span>
                {!available || data.months[hover]?.[mode] == null
                  ? available
                    ? "No recorded activity"
                    : "Activity unavailable"
                  : money(data.months[hover]![mode]!)}
              </span>
            </div>
          )}
          {hover === null && values[active] != null && (
            <span
              className={styles.pointLabel}
              aria-hidden="true"
              style={{
                left: `clamp(0px, ${((active + 0.5) / 12) * 100}% + .4rem, calc(100% - 6rem))`,
                top: `clamp(0rem, ${(y(values[active]) / chartHeight) * 100}% - 1.3rem, 80%)`,
              }}
            >
              {money(values[active])}
            </span>
          )}
        </div>
      </div>
      <div className={styles.toggle} role="group" aria-label="Balance series">
        <button
          type="button"
          aria-pressed={mode === "net"}
          onClick={() => setMode("net")}
        >
          Net
        </button>
        <span
          className={styles.toggleTrack}
          data-mode={mode}
          aria-hidden="true"
        />
        <button
          type="button"
          aria-pressed={mode === "gross"}
          onClick={() => setMode("gross")}
        >
          Gross
        </button>
      </div>
    </section>
  );
}

function ExpenseBreakdown({
  data,
  month,
  available,
}: {
  data: Tracker;
  month: string;
  available: boolean;
}) {
  const hasExpenses = available && data.groups.some(({ total }) => total > 0);
  const scale = data.groups.reduce(
    (largest, group) => Math.max(largest, group.total, group.budget),
    0,
  );
  const maxItem = data.groups.reduce(
    (largest, { amounts }) =>
      amounts.reduce((max, amount) => Math.max(max, amount), largest),
    0,
  );
  const plotExpense = (amount: number) => 60 - (amount / maxItem) * 53;

  return (
    <section
      id="expense-breakdown-card"
      data-fv-card="Expense breakdown"
      className={`${styles.panel} ${styles.expensePanel}`}
      aria-labelledby="expense-breakdown"
    >
      <div className={styles.panelHeading}>
        <div>
          <h2 id="expense-breakdown">Expense breakdown</h2>
          <p>{scopeLabel(month)}</p>
        </div>
        {hasExpenses && (
          <strong className={styles.expenseTotal}>
            <AnimatedNumber
              value={data.groups.reduce((sum, group) => sum + group.total, 0)}
              format={money}
              from={0}
            />
          </strong>
        )}
      </div>
      {available && !hasExpenses && (
        <p className={styles.inlineNotice}>
          No expenses recorded for this month.
        </p>
      )}
      {hasExpenses && (
        <>
          <div className={styles.expenseLegend}>
            <span>Recorded expenses</span>
            {data.groups.some(({ budget }) => budget > 0) && (
              <span>Budget</span>
            )}
          </div>
          <div
            className={styles.expenseBars}
            aria-label="Recorded spending and budget by category"
          >
            {data.groups.map(({ label, total, budget }) => (
              <div className={styles.expenseColumn} key={label}>
                <div className={styles.expenseAmounts}>
                  <strong
                    title={total > 0 ? `Recorded: ${money(total)}` : undefined}
                  >
                    {total > 0 ? money(total) : ""}
                  </strong>
                  <span
                    title={budget > 0 ? `Budget: ${money(budget)}` : undefined}
                  >
                    {budget > 0 ? money(budget) : ""}
                  </span>
                </div>
                <div className={styles.barSpace}>
                  {total > 0 && (
                    <div
                      className={styles.bar}
                      style={{ height: `${(total / scale) * 100}%` }}
                      aria-hidden="true"
                    />
                  )}
                  {budget > 0 && (
                    <div
                      className={`${styles.bar} ${styles.budgetBar}`}
                      style={{ height: `${(budget / scale) * 100}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <div className={styles.dotHeading}>
            Individual expenses <span>Each dot is a transaction</span>
          </div>
          <div
            className={styles.dots}
            aria-label="Individual expenses by category"
          >
            {data.groups.map(({ amounts, label }) => {
              const smallest = amounts.reduce(
                (min, amount) => Math.min(min, amount),
                Infinity,
              );
              const largest = amounts.reduce(
                (max, amount) => Math.max(max, amount),
                0,
              );
              return (
                <div key={label}>
                  {amounts.length > 0 && (
                    <svg
                      viewBox="0 0 34 66"
                      role="img"
                      aria-label={`${label}: ${amounts.map(money).join(", ")}`}
                    >
                      <g key={month} className={styles.dotEntries}>
                        <line
                          x1={17}
                          x2={17}
                          y1={plotExpense(largest)}
                          y2={plotExpense(smallest)}
                          className={styles.dotRange}
                        />
                        {amounts.map((amount, index) => {
                          const endpoint =
                            amount === smallest || amount === largest;
                          const offset = endpoint ? 0 : [0, 2, -2][index % 3]!;
                          return (
                            <circle
                              key={index}
                              cx={17 + offset}
                              cy={plotExpense(amount)}
                              r={endpoint ? 2.05 : 1.25}
                              data-endpoint={endpoint}
                            >
                              <title>{money(amount)}</title>
                            </circle>
                          );
                        })}
                      </g>
                    </svg>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      {available && Boolean(data.counts[0]?.value) && (
        <div className={styles.expenseCounts}>
          {data.counts.map(({ label, value }) => (
            <div key={label}>
              <strong>
                <AnimatedNumber value={value} format={integer} />
              </strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function GoalProgress({
  goal,
  month,
}: {
  goal: FinancialGoal;
  month: string;
}) {
  const [history, setHistory] = useState<{
    key: string;
    rows: { date: string; amount: number }[] | null;
  }>();
  const goalId = goal.id;
  const historyKey = `${goalId}:${goal.saved_amount}`;
  useEffect(() => {
    if (!goalId) return;
    let cancelled = false;
    activityRequest<{ date: string; amount: number }[]>(
      `/api/goals/${encodeURIComponent(goalId)}/contributions`,
    )
      .then((rows) => {
        if (!cancelled) setHistory({ key: historyKey, rows });
      })
      .catch(() => {
        if (!cancelled) setHistory({ key: historyKey, rows: null });
      });
    return () => {
      cancelled = true;
    };
  }, [goalId, historyKey]);
  const target = cents(goal.target_amount);
  const historical = history?.key === historyKey ? history.rows : undefined;
  const actual = historical?.reduce(
    (total, row) =>
      row.date.slice(0, 7) <= month
        ? total + Math.round(row.amount * 100)
        : total,
    0,
  );
  const progress =
    target > 0 && actual !== undefined ? (100 * actual) / target : null;
  // Phase 3, §7 #6 — one % value: the card text, the bar's
  // aria-valuenow and the width all floor the same number, so the
  // "16%" on the card can never read "17%" on the bar.
  const percent = (value: number) => `${Math.floor(value)}%`;
  const status =
    target <= 0
      ? "No target set"
      : historical === null || !goalId
        ? "Unavailable"
        : "Loading…";
  // Milestones (2 Dec 2026): ticks at 25/50/75% on the bar, and a
  // completion state at 100% — volt glow on the fill plus a "Goal
  // reached" note, no confetti, no new dependency.
  const rounded =
    progress === null ? null : Math.min(100, Math.round(progress));
  const milestones = goalMilestones(rounded);
  const complete = isGoalComplete(rounded);
  return (
    <div className={styles.goal}>
      <span>{goal.name}</span>
      <div
        className={styles.track}
        role={progress === null ? undefined : "progressbar"}
        aria-label={goal.name}
        aria-valuenow={rounded ?? undefined}
        data-complete={complete || undefined}
      >
        <span style={{ "--fill": fill(progress) } as CSSProperties} />
        {milestones.map((milestone) => (
          <i
            key={milestone.at}
            style={{ left: `${milestone.at}%` }}
            data-reached={milestone.reached || undefined}
            aria-hidden="true"
          />
        ))}
      </div>
      <span>
        {progress === null ? (
          status
        ) : (
          <>
            <AnimatedNumber value={progress} format={percent} from={0} />
            {complete && (
              <span className={styles.goalComplete}> ✓ Goal reached</span>
            )}
          </>
        )}
      </span>
    </div>
  );
}

export default function TrackerOverview({
  month,
  currentMonth,
  onMonth,
  profile,
  transactions,
  goals,
  loading,
  error,
  onRetry,
  onReport,
  onAddMoney,
  holdingsValue,
  holdingsLoading,
}: {
  month: string;
  currentMonth: string;
  onMonth: (value: string) => void;
  profile: FinancialProfile;
  transactions: Transaction[];
  goals: FinancialGoal[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onReport?: () => void;
  /** Phase 3: the hero's volt "Add money" pill opens the form. */
  onAddMoney?: () => void;
  /**
   * Phase 6: the holdings' current value from the portfolio summary
   * (null while it is still loading or failed to price). The hero net
   * worth and the Invested pot both derive from it — see the single
   * `netWorth` definition in lib/profile.ts. While the summary loads
   * the figure is unknown, shown as "…", never a cost-basis stand-in.
   */
  holdingsValue?: number | null;
  /** Phase 6: the portfolio summary is still loading. */
  holdingsLoading?: boolean;
}) {
  const data = useMemo(
    () => trackerData(transactions, profile, month),
    [transactions, profile, month],
  );
  // A3 restore (2 Dec 2026): the previous month's total expenses, for
  // Top spending's "Vs previous period" line — the same transactions,
  // one month back, via the shared monthlyCashFlow helper.
  const previousMonthExpenses = useMemo(
    () => monthlyCashFlow(transactions, shiftMonth(month, -1)).expenses,
    [transactions, month],
  );
  const available = !loading && !error;
  const balance = available ? data.balance : null;
  const change = available ? data.change : null;
  // Phase 3 hero — one huge serif figure, never one mixed total:
  // net worth (cash + holdings at CURRENT value − debt, the single
  // definition in lib/profile.ts — the same one the login preview
  // shows) with its derivation spelled out underneath, then the
  // three pots split below that. The derivation reads its terms from
  // the same values netWorth() uses (profile.current_savings,
  // holdingsValue, profile.existing_debt_total) — never hardcoded —
  // and shows the same honest unknown states as the total ("…" while
  // the holdings load, "–" when a term is unknown). Each pot derives
  // from its own record — spendable is the recorded running balance,
  // invested is the holdings' current value, goals is the sum saved
  // across goals — and the notes say why they never add up to the
  // total: goal savings sit inside savings, spendable is this
  // month's running balance.
  const worth = netWorth(profile, holdingsValue ?? null);
  const netRupees = worth === null ? null : Math.floor(worth);
  const netPaise =
    worth === null || netRupees === null
      ? null
      : Math.round((worth - netRupees) * 100);
  const invested = holdingsValue ?? null;
  const savings =
    profile.current_savings === null
      ? null
      : cents(profile.current_savings) / 100;
  const debt =
    profile.existing_debt_total === null
      ? null
      : cents(profile.existing_debt_total) / 100;
  // A non-investing profile holds nothing — netWorth() adds ₹0 for
  // it, so the derivation shows ₹0 rather than an unknown figure.
  const holdings = profile.already_investing ? invested : 0;
  const goalsSaved = goals.reduce(
    (sum, goal) => sum + cents(goal.saved_amount ?? "0") / 100,
    0,
  );
  const pots: {
    label: string;
    value: number | null;
    pending?: boolean;
    note: string;
  }[] = [
    {
      label: "Spendable",
      value: balance,
      note: "This month's recorded running balance",
    },
    {
      label: "Invested",
      // `holdings`, not `invested`: a non-investing profile holds ₹0,
      // so the pot shows ₹0.00 like the derivation beside it — not
      // "–" for unknown. An investing profile still shows "…" while
      // the priced holdings load (value null + pending).
      value: holdings,
      pending: holdingsLoading,
      note: "Holdings at their current value",
    },
    {
      label: "Goals",
      value: goalsSaved,
      note: "Saved across goals — held within savings",
    },
  ];
  return (
    <div className={styles.overview}>
      <header className="mb-4">
        <FvEyebrow>FinVerse / Dashboard</FvEyebrow>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <h1 className="font-fv-serif text-fv-title text-on-canvas leading-none">
            Your money
          </h1>
          <MonthPills
            months={data.months}
            month={month}
            onMonth={onMonth}
            currentMonth={currentMonth}
          />
        </div>
      </header>
      {(loading || error) && (
        <div className={styles.dataNotice} role={error ? "alert" : "status"}>
          {loading ? "Loading recorded activity…" : error}
          {!loading && error && (
            <button
              type="button"
              className="dash-small-button"
              onClick={onRetry}
            >
              Try again
            </button>
          )}
        </div>
      )}
      <div className={styles.layout}>
        <div className={styles.hero}>
          <TopSpending
            data={data}
            month={month}
            available={available}
            previousExpenses={previousMonthExpenses}
            previousMonth={shiftMonth(month, -1)}
          />
          <section
            id="net-worth-card"
            data-fv-card="Net worth"
            className={`${styles.bankCard}`}
            aria-labelledby="net-worth"
          >
            <div className={styles.bankTop}>
              <Icon name="wallet" />
              <span>Net worth · how it adds up</span>
            </div>
            <h2 id="net-worth">Net worth</h2>
            <p className={styles.bankValue}>
              {netRupees === null || netPaise === null ? (
                holdingsLoading ? (
                  "…"
                ) : (
                  "–"
                )
              ) : (
                <>
                  <CountUp
                    value={netRupees}
                    format={(value) =>
                      `₹${numberFormat.format(Math.round(value))}`
                    }
                    from={0}
                  />
                  <span className="text-[0.4em] align-baseline">
                    .{String(netPaise).padStart(2, "0")}
                  </span>
                </>
              )}
            </p>
            <p className={styles.bankDerivation} data-derivation>
              <span>
                {`Savings ${savings === null ? "–" : money(savings)}`}
              </span>{" "}
              +{" "}
              <span>
                {`Holdings ${
                  holdings === null
                    ? holdingsLoading
                      ? "…"
                      : "–"
                    : money(holdings)
                }`}
              </span>{" "}
              − <span>{`Debt ${debt === null ? "–" : money(debt)}`}</span>
            </p>
            <dl className={styles.pots}>
              {pots.map((pot) => (
                <div key={pot.label}>
                  <dt className="font-mono text-[11px] tracking-[0.16em] uppercase">
                    {pot.label}
                  </dt>
                  <dd className="text-sm font-semibold tabular-nums">
                    {pot.pending
                      ? "…"
                      : pot.value === null
                        ? "–"
                        : money(pot.value)}
                  </dd>
                  <p className={styles.potNote}>{pot.note}</p>
                </div>
              ))}
            </dl>
            <p className={`mt-2 text-sm leading-5 ${styles.bankNote}`}>
              The pots are different views of the same money, not parts that add
              up to net worth — goal savings sit inside your savings, and
              Spendable is this month's recorded running balance. Invested is
              your holdings at their current value — what they are worth now,
              not what you paid for them.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {onAddMoney && (
                <button
                  type="button"
                  onClick={onAddMoney}
                  className="fv-on-volt inline-flex min-h-10 items-center gap-1.5 rounded-full bg-fv-volt px-4 py-2 text-sm font-bold"
                >
                  <Icon name="plus" className="size-3.5" />
                  Add money
                </button>
              )}
              <div
                className={`inline-flex rounded-full border p-0.5 ${styles.periodToggle}`}
                role="group"
                aria-label="Period"
              >
                {(
                  [
                    { label: "This month", key: currentMonth },
                    {
                      label: "Last month",
                      key: shiftMonth(currentMonth, -1),
                    },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.label}
                    type="button"
                    aria-pressed={month === option.key}
                    onClick={() => onMonth(option.key)}
                    className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
                      month === option.key ? "bg-[#f4f6f1] text-[#122d28]" : ""
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.bankBottom}>
              <p>
                {change === null ? (
                  "Running transaction total"
                ) : (
                  <>
                    <AnimatedNumber value={change} format={changeLabel} />{" "}
                    <span>vs last month</span>
                  </>
                )}
              </p>
            </div>
          </section>
        </div>
        <div
          id="metrics"
          data-fv-card="Actuals against targets"
          className={styles.metrics}
          aria-label="Actuals against targets"
        >
          {data.metrics.map(({ label, actual, target }) => {
            const ratio =
              available && actual !== null && target
                ? (100 * actual) / target
                : null;
            return (
              <section
                key={label}
                data-metric={label.toLowerCase()}
                className={`${styles.panel} ${styles.metric}`}
              >
                <h2>{label}</h2>
                <dl>
                  <div>
                    <dt>Actual</dt>
                    <dd
                      title={
                        available && actual !== null
                          ? actual === target
                            ? "Exactly on plan"
                            : `${money(Math.abs(actual - target))} ${actual > target ? "above" : "below"} plan`
                          : undefined
                      }
                    >
                      {available && actual !== null ? (
                        <AnimatedNumber
                          value={actual}
                          format={money}
                          from={0}
                        />
                      ) : (
                        "–"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Target</dt>
                    <dd>
                      <AnimatedNumber value={target} format={money} from={0} />
                    </dd>
                  </div>
                </dl>
                <p className={styles.ratio}>
                  {ratio === null ? (
                    "–"
                  ) : (
                    <AnimatedNumber value={ratio} format={percent} from={0} />
                  )}
                </p>
                <div
                  className={`${styles.track} ${styles.metricTrack}`}
                  aria-hidden="true"
                  style={{ "--fill": fill(ratio) } as CSSProperties}
                >
                  <span />
                  {ratio !== null && <i />}
                </div>
              </section>
            );
          })}
        </div>
        <SpendingPace data={data} month={month} available={available} />
        <BalanceDevelopment
          data={data}
          month={month}
          onMonth={onMonth}
          available={available}
        />
        <ExpenseBreakdown data={data} month={month} available={available} />
        <div className={`${styles.panel} ${styles.snapshotPanel}`}>
          <SummaryCards
            profile={profile}
            onReport={onReport}
            holdingsValue={holdingsValue ?? null}
            holdingsLoading={holdingsLoading}
          />
          {month < currentMonth && goals.length > 0 && (
            <details className={styles.goalHistory}>
              <summary>Saving progress in {scopeLabel(month)}</summary>
              <div className={styles.goals}>
                {goals.slice(0, 3).map((goal) => (
                  <GoalProgress
                    key={goal.id ?? goal.name}
                    goal={goal}
                    month={month}
                  />
                ))}
                <div className={styles.goalScale} aria-hidden="true">
                  <span>0%</span>
                  <span>50%</span>
                  <span>100%</span>
                </div>
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
