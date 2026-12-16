/**
 * Companion update rules (16 Dec 2026): pure functions that turn the
 * user's own data into candidate updates. No I/O and no model here —
 * every figure in a candidate is computed in code, and every candidate
 * carries a code-built template text that is correct by construction.
 * The model may later rewrite the text, but only the facts below are
 * evidence for the guardrail, so a rewrite can never add a number.
 */

export type CompanionKind =
  | 'DAILY_BRIEFING'
  | 'BILL_DUE'
  | 'GOAL_BEHIND'
  | 'GOAL_MILESTONE'
  | 'SPENDING_SPIKE'
  | 'HOLDING_MOVE';

export type FactValue = string | number | boolean | null;
export type Facts = Record<string, FactValue>;

export interface Candidate {
  kind: CompanionKind;
  /** Unique per user: the same event never produces two updates. */
  dedupeKey: string;
  title: string;
  body: string;
  /** In-app page the update points to. */
  link: string;
  facts: Facts;
}

export interface RuleTransaction {
  amount: number;
  category: string;
  /** IST calendar date, YYYY-MM-DD. */
  date: string;
}

export interface RuleBill {
  id: string;
  name: string;
  amount: number;
  paidTotal: number;
  dueDate: string;
}

export interface RuleGoal {
  id: string;
  name: string;
  target: number;
  saved: number;
  /** YYYY-MM-DD; the plan runs from start to target date. */
  startDate: string;
  targetDate: string;
}

export interface RuleQuote {
  symbol: string;
  name: string | null;
  price: number;
  previousClose: number | null;
  /** Hours since the quote was fetched. */
  ageHours: number;
  held: boolean;
}

export interface RuleBudget {
  totalBudgeted: number;
  totalSpent: number;
  totalRemaining: number;
}

export interface RuleInput {
  /** Today in IST, YYYY-MM-DD. */
  today: string;
  transactions: RuleTransaction[];
  bills: RuleBill[];
  goals: RuleGoal[];
  quotes: RuleQuote[];
  budget: RuleBudget | null;
}

/** Never more than this many updates from one day's run. */
export const MAX_UPDATES_PER_RUN = 6;
export const BILL_LOOKAHEAD_DAYS = 3;
export const OVERDUE_WINDOW_DAYS = 7;
export const MILESTONES = [25, 50, 75, 100] as const;
/** A goal is "behind" when saved trails the plan by this many points. */
export const BEHIND_MARGIN_POINTS = 10;
/** Spend this much above the usual level counts as a spike... */
export const SPIKE_RATIO = 1.5;
/** ...and only if the gap is at least this many rupees. */
export const SPIKE_MIN_RUPEES = 1_000;
export const MOVE_MIN_PERCENT = 3;
/** Quotes older than this are not treated as today's move. */
export const MOVE_MAX_AGE_HOURS = 36;

const inr = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

export function rupees(value: number): string {
  return `₹${inr.format(round2(value))}`;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

export function addDays(key: string, delta: number): string {
  return new Date((dayNumber(key) + delta) * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function billCandidates(input: RuleInput): Candidate[] {
  const out: Candidate[] = [];
  for (const bill of input.bills) {
    const amountDue = round2(bill.amount - bill.paidTotal);
    if (amountDue <= 0) continue;
    const daysLeft = daysBetween(input.today, bill.dueDate);
    if (daysLeft > BILL_LOOKAHEAD_DAYS || daysLeft < -OVERDUE_WINDOW_DAYS) {
      continue;
    }
    const overdue = daysLeft < 0;
    const when =
      daysLeft === 0
        ? 'today'
        : overdue
          ? `${plural(-daysLeft, 'day')} ago`
          : `in ${plural(daysLeft, 'day')}`;
    out.push({
      kind: 'BILL_DUE',
      dedupeKey: `bill:${bill.id}:${bill.dueDate}:${overdue ? 'late' : 'soon'}`,
      title: overdue ? `${bill.name} is overdue` : `${bill.name} is due soon`,
      body: overdue
        ? `${rupees(amountDue)} for ${bill.name} was due ${when}. Record the payment or pay it from Bills.`
        : `${rupees(amountDue)} for ${bill.name} is due ${when}.`,
      link: '/bills',
      facts: {
        billName: bill.name,
        amountDue,
        daysLeft,
        daysOverdue: overdue ? -daysLeft : 0,
      },
    });
  }
  return out;
}

export function goalCandidates(input: RuleInput): Candidate[] {
  const out: Candidate[] = [];
  for (const goal of input.goals) {
    if (goal.target <= 0) continue;
    const progressPercent = round2((goal.saved / goal.target) * 100);
    const reached = [...MILESTONES]
      .reverse()
      .find((milestone) => progressPercent >= milestone);
    if (reached !== undefined) {
      out.push({
        kind: 'GOAL_MILESTONE',
        dedupeKey: `goal:${goal.id}:m${reached}`,
        title:
          reached === 100
            ? `${goal.name}: goal reached`
            : `${goal.name}: ${reached}% saved`,
        body:
          reached === 100
            ? `You've saved ${rupees(goal.saved)} of ${rupees(goal.target)} for ${goal.name}. Goal reached!`
            : `You've saved ${rupees(goal.saved)} of ${rupees(goal.target)} for ${goal.name}, ${progressPercent}% of the way.`,
        link: '/goals',
        facts: {
          goalName: goal.name,
          milestonePercent: reached,
          progressPercent,
          saved: round2(goal.saved),
          target: round2(goal.target),
        },
      });
    }
    const total = daysBetween(goal.startDate, goal.targetDate);
    const elapsed = daysBetween(goal.startDate, input.today);
    const daysLeft = daysBetween(input.today, goal.targetDate);
    if (total <= 0 || elapsed <= 0 || daysLeft <= 0) continue;
    if (progressPercent >= 100) continue;
    const expectedPercent = round2(Math.min(100, (elapsed / total) * 100));
    if (progressPercent > expectedPercent - BEHIND_MARGIN_POINTS) continue;
    const remaining = round2(goal.target - goal.saved);
    const monthsLeft = Math.max(1, Math.ceil(daysLeft / 30));
    const monthlyNeeded = round2(remaining / monthsLeft);
    out.push({
      kind: 'GOAL_BEHIND',
      dedupeKey: `goal-behind:${goal.id}:${input.today.slice(0, 7)}`,
      title: `${goal.name} is behind plan`,
      body: `${goal.name} is ${progressPercent}% saved, but the plan expects ${expectedPercent}% by now. Saving ${rupees(monthlyNeeded)} a month for ${plural(monthsLeft, 'month')} would close the gap.`,
      link: '/goals',
      facts: {
        goalName: goal.name,
        progressPercent,
        expectedPercent,
        remaining,
        monthlyNeeded,
        monthsLeft,
      },
    });
  }
  return out;
}

/**
 * Month-to-date spend per category, compared with the average of the
 * previous three months over the same days (1st to today's day). A
 * category needs spend in at least two of those months to have a
 * "usual" level — one old month is not a pattern.
 */
export function spikeCandidates(input: RuleInput): Candidate[] {
  const thisMonth = input.today.slice(0, 7);
  const dayOfMonth = Number(input.today.slice(8, 10));
  const priorMonths = [1, 2, 3].map((n) => shiftMonth(thisMonth, -n));
  const spend = new Map<string, Map<string, number>>();
  for (const t of input.transactions) {
    if (t.amount >= 0) continue;
    if (Number(t.date.slice(8, 10)) > dayOfMonth) continue;
    const month = t.date.slice(0, 7);
    if (month !== thisMonth && !priorMonths.includes(month)) continue;
    if (month === thisMonth && t.date > input.today) continue;
    const byMonth = spend.get(t.category) ?? new Map<string, number>();
    byMonth.set(month, (byMonth.get(month) ?? 0) + Math.round(-t.amount * 100));
    spend.set(t.category, byMonth);
  }
  const spikes: Array<Candidate & { gap: number }> = [];
  for (const [category, byMonth] of spend) {
    const history = priorMonths
      .map((month) => byMonth.get(month) ?? 0)
      .filter((paise) => paise > 0);
    if (history.length < 2) continue;
    const usualByNow = round2(
      history.reduce((a, b) => a + b, 0) / history.length / 100,
    );
    const spentSoFar = round2((byMonth.get(thisMonth) ?? 0) / 100);
    const gap = round2(spentSoFar - usualByNow);
    if (spentSoFar < usualByNow * SPIKE_RATIO || gap < SPIKE_MIN_RUPEES) {
      continue;
    }
    const percentAbove = round2((gap / usualByNow) * 100);
    spikes.push({
      kind: 'SPENDING_SPIKE',
      dedupeKey: `spike:${category.toLowerCase()}:${thisMonth}`,
      title: `${category} spending is high`,
      body: `You've spent ${rupees(spentSoFar)} on ${category} this month. By this date you usually spend about ${rupees(usualByNow)}, so this is ${percentAbove}% more.`,
      link: '/transactions',
      facts: { category, spentSoFar, usualByNow, gap, percentAbove },
      gap,
    });
  }
  return spikes
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 2)
    .map(({ gap: _gap, ...candidate }) => candidate);
}

export function moveCandidates(input: RuleInput): Candidate[] {
  const moves: Array<Candidate & { size: number }> = [];
  for (const quote of input.quotes) {
    if (!quote.previousClose || quote.previousClose <= 0) continue;
    if (quote.ageHours > MOVE_MAX_AGE_HOURS) continue;
    const changePercent = round2(
      ((quote.price - quote.previousClose) / quote.previousClose) * 100,
    );
    if (Math.abs(changePercent) < MOVE_MIN_PERCENT) continue;
    const label = quote.name ?? quote.symbol;
    const direction = changePercent > 0 ? 'up' : 'down';
    moves.push({
      kind: 'HOLDING_MOVE',
      dedupeKey: `move:${quote.symbol}:${input.today}`,
      title: `${label} is ${direction} ${Math.abs(changePercent)}%`,
      body: `${label}${quote.held ? ', which you hold,' : ' on your watchlist'} moved ${changePercent}% to ${rupees(quote.price)} since the previous close.`,
      link: `/market/stock/${encodeURIComponent(quote.symbol)}`,
      facts: {
        symbol: quote.symbol,
        name: label,
        changePercent,
        absChangePercent: Math.abs(changePercent),
        price: round2(quote.price),
        previousClose: round2(quote.previousClose),
        held: quote.held,
      },
      size: Math.abs(changePercent),
    });
  }
  return moves
    .sort((a, b) => b.size - a.size)
    .slice(0, 3)
    .map(({ size: _size, ...candidate }) => candidate);
}

/**
 * The daily briefing appears only for someone who uses the app: a
 * transaction in the last 30 days or a bill on file. An empty account
 * gets no "you spent ₹0" note every morning.
 */
export function briefingCandidate(input: RuleInput): Candidate | null {
  const active =
    input.bills.length > 0 ||
    input.transactions.some(
      (t) =>
        daysBetween(t.date, input.today) >= 0 &&
        daysBetween(t.date, input.today) <= 30,
    );
  if (!active) return null;
  const yesterday = addDays(input.today, -1);
  const spentYesterday = round2(
    input.transactions
      .filter((t) => t.amount < 0 && t.date === yesterday)
      .reduce((sum, t) => sum + Math.round(-t.amount * 100), 0) / 100,
  );
  const dueThisWeek = input.bills.filter((bill) => {
    const days = daysBetween(input.today, bill.dueDate);
    return days >= 0 && days <= 7 && bill.amount - bill.paidTotal > 0;
  });
  const billsDueAmount = round2(
    dueThisWeek.reduce(
      (sum, bill) => sum + Math.round((bill.amount - bill.paidTotal) * 100),
      0,
    ) / 100,
  );
  const parts = [
    spentYesterday > 0
      ? `You spent ${rupees(spentYesterday)} yesterday.`
      : 'You recorded no spending yesterday.',
  ];
  if (input.budget && input.budget.totalBudgeted > 0) {
    parts.push(
      input.budget.totalRemaining >= 0
        ? `${rupees(input.budget.totalRemaining)} of this month's budget is left.`
        : `This month's budget is over by ${rupees(-input.budget.totalRemaining)}.`,
    );
  }
  parts.push(
    dueThisWeek.length > 0
      ? `${plural(dueThisWeek.length, 'bill')} worth ${rupees(billsDueAmount)} ${dueThisWeek.length === 1 ? 'is' : 'are'} due this week.`
      : 'No bills are due this week.',
  );
  return {
    kind: 'DAILY_BRIEFING',
    dedupeKey: `briefing:${input.today}`,
    title: 'Your money today',
    body: parts.join(' '),
    link: '/dashboard',
    facts: {
      spentYesterday,
      budgetRemaining: input.budget
        ? round2(input.budget.totalRemaining)
        : null,
      budgetOverBy:
        input.budget && input.budget.totalRemaining < 0
          ? round2(-input.budget.totalRemaining)
          : null,
      monthSpent: input.budget ? round2(input.budget.totalSpent) : null,
      billsDueCount: dueThisWeek.length,
      billsDueAmount,
    },
  };
}

/**
 * All of today's candidates: the briefing first (it is the day's
 * summary), then the most urgent — overdue and due bills, spending
 * spikes, goals behind plan, big moves, milestones — capped at
 * MAX_UPDATES_PER_RUN in total.
 */
export function buildCandidates(input: RuleInput): Candidate[] {
  const order: Record<CompanionKind, number> = {
    DAILY_BRIEFING: -1,
    BILL_DUE: 0,
    SPENDING_SPIKE: 1,
    GOAL_BEHIND: 2,
    HOLDING_MOVE: 3,
    GOAL_MILESTONE: 4,
  };
  const briefing = briefingCandidate(input);
  const rest = [
    ...billCandidates(input),
    ...spikeCandidates(input),
    ...goalCandidates(input),
    ...moveCandidates(input),
  ]
    .map((candidate, index) => ({ candidate, index }))
    .sort(
      (a, b) =>
        order[a.candidate.kind] - order[b.candidate.kind] || a.index - b.index,
    )
    .map(({ candidate }) => candidate);
  return [...(briefing ? [briefing] : []), ...rest].slice(
    0,
    MAX_UPDATES_PER_RUN,
  );
}
