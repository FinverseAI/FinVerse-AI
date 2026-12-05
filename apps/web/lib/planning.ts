import { cents, type FinancialGoal } from "./profile.ts";

/**
 * Pure planning helpers for the Planning hub, goal detail pages and
 * bills forecasting (items 75–77, 87). No I/O, no invented figures:
 * every function derives its answer from the caller's real numbers.
 */

// --- Planning hub (item 75) --------------------------------------------

export type PlanAllocation = {
  id: string;
  label: string;
  amount: number;
};

export function buildMonthlyPlan(
  surplus: number,
  allocations: PlanAllocation[],
): {
  total: number;
  remainder: number;
  balanced: boolean;
  surplus: number;
} {
  const total = allocations.reduce((sum, item) => sum + item.amount, 0);
  const remainder = Math.round((surplus - total) * 100) / 100;
  return { total, remainder, balanced: remainder === 0, surplus };
}

/**
 * Re-balance a plan so its parts sum exactly to the surplus: the
 * shortfall (or excess) lands on the last allocation (investments),
 * never silently dropped.
 */ export function rebalancePlan(
  surplus: number,
  allocations: PlanAllocation[],
): PlanAllocation[] {
  if (!allocations.length) return allocations;
  const total = allocations.reduce((sum, item) => sum + item.amount, 0);
  const remainder = Math.round((surplus - total) * 100) / 100;
  return allocations.map((item, index) =>
    index === allocations.length - 1
      ? {
          ...item,
          amount: Math.max(
            0,
            Math.round((item.amount + remainder) * 100) / 100,
          ),
        }
      : item,
  );
}

/**
 * The default monthly split of the surplus: 35% emergency fund
 * (capped at ₹10,000), 45% to the top goal, 20% to debt when there is
 * any, the rest to investments.
 *
 * Phase 3, §7 #5 — one row per goal: when the top goal IS the
 * Emergency fund, the 35% emergency slice and the 45% top-goal slice
 * are the same pot, so they merge into ONE "Emergency fund" row
 * (80% of surplus, capped part included) instead of two rows for the
 * same goal. The totals still balance to the surplus.
 */
export function defaultPlanAllocations(
  surplus: number,
  topGoal: { name: string } | null,
  debt: number,
): PlanAllocation[] {
  const emergency = Math.min(Math.max(0, Math.round(surplus * 0.35)), 10000);
  const goalShare = topGoal ? Math.round(surplus * 0.45) : 0;
  const debtShare = debt > 0 ? Math.round(surplus * 0.2) : 0;
  const investments = Math.max(
    0,
    Math.round(surplus - emergency - goalShare - debtShare),
  );
  const list: PlanAllocation[] = [];
  if (topGoal && topGoal.name.trim().toLowerCase() === "emergency fund") {
    list.push({
      id: "emergency",
      label: "Emergency fund",
      amount: emergency + goalShare,
    });
  } else {
    list.push({ id: "emergency", label: "Emergency fund", amount: emergency });
    if (topGoal) {
      list.push({
        id: "goal",
        label: `${topGoal.name} (goal)`,
        amount: goalShare,
      });
    }
  }
  if (debt > 0) {
    list.push({ id: "debt", label: "Debt payoff", amount: debtShare });
  }
  list.push({ id: "investments", label: "Investments", amount: investments });
  return list;
}

// --- Goal detail (items 76–77) -----------------------------------------

export type GoalPace = {
  saved: number;
  target: number;
  remaining: number;
  percent: number;
  monthsLeft: number;
  /** Monthly amount that reaches the target on time, ₹. */
  monthlyPace: number;
  /** "ahead" / "behind" / "on track" against the straight-line plan. */
  verdict: "ahead" | "behind" | "on track";
  /** ₹ ahead (+) or behind (−) the straight-line plan. */
  paceGap: number;
  /** Projected completion date from the current monthly pace. */
  projectedDate: string | null;
  /** Completion date if one month is skipped, from the current pace. */
  skipOneMonthDate: string | null;
};

function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, date.getDate());
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function goalPace(goal: FinancialGoal, today = new Date()): GoalPace {
  const saved = cents(goal.saved_amount ?? "0") / 100;
  const target = Number(goal.target_amount);
  const remaining = Math.max(0, target - saved);
  const percent = target > 0 ? (saved / target) * 100 : 0;
  const deadline = new Date(`${goal.target_date}T12:00:00`);
  const daysLeft = Math.max(
    0,
    Math.ceil((deadline.getTime() - today.getTime()) / 86400000),
  );
  const monthsLeft = Math.max(1, Math.ceil(daysLeft / (365.25 / 12)));
  const monthlyPace =
    remaining > 0 ? Math.ceil((remaining / monthsLeft) * 100) / 100 : 0;
  // Straight-line pacing against the goal's start date
  // (missing-functionality audit, 4 Dec 2026): the expected saving
  // on any day is target × (elapsed days ÷ total days from start to
  // deadline). Saved ahead of that line is "ahead", behind it is
  // "behind", exactly on it is "on track"; a reached goal (nothing
  // left) stays "ahead". paceGap is ₹ saved minus ₹ expected — plus
  // when ahead, minus when behind.
  //
  // Fallback, and the reason the verdict can still be "on track"
  // without a start date: goals created before start_date existed
  // carry none, so the start falls back to created_at when the
  // record carries it, else to the previous behaviour — reached
  // (nothing left), behind (deadline passed with money still
  // needed), or on track — with paceGap the ₹ still needed when
  // behind, 0 otherwise.
  const startKey =
    goal.start_date ?? (goal.created_at ? goal.created_at.slice(0, 10) : null);
  const start =
    startKey && /^\d{4}-\d{2}-\d{2}$/.test(startKey)
      ? new Date(`${startKey}T12:00:00`)
      : null;
  let verdict: GoalPace["verdict"];
  let paceGap: number;
  if (start && Number.isFinite(start.getTime()) && start <= deadline) {
    const totalDays = Math.max(
      1,
      Math.ceil((deadline.getTime() - start.getTime()) / 86400000),
    );
    const elapsedDays = Math.min(
      totalDays,
      Math.max(0, Math.ceil((today.getTime() - start.getTime()) / 86400000)),
    );
    const expected =
      Math.round(((target * elapsedDays) / totalDays) * 100) / 100;
    paceGap = Math.round((saved - expected) * 100) / 100;
    verdict =
      remaining <= 0
        ? "ahead"
        : saved > expected
          ? "ahead"
          : saved === expected
            ? "on track"
            : "behind";
  } else {
    const overdue = daysLeft === 0 && remaining > 0;
    verdict = remaining <= 0 ? "ahead" : overdue ? "behind" : "on track";
    paceGap = overdue ? remaining : 0;
  }
  const monthsToFinish =
    monthlyPace > 0 ? Math.ceil(remaining / monthlyPace) : null;
  const projectedDate =
    remaining <= 0
      ? dateKey(today)
      : monthsToFinish === null
        ? null
        : dateKey(addMonths(today, monthsToFinish));
  const skipOneMonthDate =
    remaining <= 0 || monthsToFinish === null
      ? projectedDate
      : dateKey(addMonths(today, monthsToFinish + 1));
  return {
    saved,
    target,
    remaining,
    percent,
    monthsLeft,
    monthlyPace,
    verdict,
    paceGap,
    projectedDate,
    skipOneMonthDate,
  };
}

/** Next uncrossed milestone (25 / 50 / 75 / 100%), or null when done. */
export function nextMilestone(goal: FinancialGoal): {
  percent: number;
  amount: number;
} | null {
  const saved = cents(goal.saved_amount ?? "0") / 100;
  const target = Number(goal.target_amount);
  if (!(target > 0)) return null;
  for (const percent of [25, 50, 75, 100]) {
    if ((saved / target) * 100 < percent) {
      return { percent, amount: (target * percent) / 100 };
    }
  }
  return null;
}

/** Highest milestone already crossed (25 / 50 / 75 / 100), or null. */
export function crossedMilestone(goal: FinancialGoal): number | null {
  const saved = cents(goal.saved_amount ?? "0") / 100;
  const target = Number(goal.target_amount);
  if (!(target > 0)) return null;
  let crossed: number | null = null;
  for (const percent of [25, 50, 75, 100]) {
    if ((saved / target) * 100 >= percent) crossed = percent;
  }
  return crossed;
}

// --- Bills forecasting (item 87) ----------------------------------------

export type BillDue = {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
  paidTotal?: number;
};

export function cashCover30(
  bills: BillDue[],
  /** Cash on hand today, ₹. */
  balance: number,
  /** Expected income before the next payday, ₹ (0 when none). */
  expectedIncome: number,
  today = new Date(),
): {
  dueTotal: number;
  dueCount: number;
  projectedCash: number;
  covered: boolean;
  /** The first bill that would push cash negative, if any. */
  shortfall: { bill: BillDue; gap: number } | null;
} {
  const start = dateKey(today);
  const end = dateKey(addMonths(today, 1));
  const upcoming = bills
    .filter((bill) => {
      const remainder = bill.amount - (bill.paidTotal ?? 0);
      return remainder > 0 && bill.dueDate >= start && bill.dueDate <= end;
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const dueTotal = upcoming.reduce(
    (sum, bill) => sum + (bill.amount - (bill.paidTotal ?? 0)),
    0,
  );
  const projectedCash = balance + expectedIncome - dueTotal;
  let shortfall: { bill: BillDue; gap: number } | null = null;
  let running = balance + expectedIncome;
  for (const bill of upcoming) {
    running -= bill.amount - (bill.paidTotal ?? 0);
    if (running < 0 && !shortfall) {
      shortfall = { bill, gap: Math.round(-running * 100) / 100 };
    }
  }
  return {
    dueTotal: Math.round(dueTotal * 100) / 100,
    dueCount: upcoming.length,
    projectedCash: Math.round(projectedCash * 100) / 100,
    covered: projectedCash >= 0,
    shortfall,
  };
}
