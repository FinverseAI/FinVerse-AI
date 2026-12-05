/**
 * In-app notifications — no email, no new infra. Two sources feed the
 * notification centre, both rendered the same way:
 *
 * - Bills: a bill becomes a notification while it is unpaid and its due
 *   date is past, today, or within the next week. Fully paid bills never
 *   appear. The list is recomputed from the bills on every render, so
 *   there is no read/unread state to store: paying a bill (or its due
 *   date passing out of the window) removes its notification.
 * - Price alerts: a watchlist alert that fired (the price crossed its
 *   target on a market-overview load) stays in the centre until the
 *   price moves back across the threshold and the alert re-arms. The
 *   fired list comes from GET /api/market/alerts; evaluation happens
 *   on the market overview, not here.
 *
 * Notification preference toggles (missing-functionality audit, item
 * 13): the settings toggles write the keys below, and this module is
 * their single source of truth — the settings form, the feed builder
 * and the notification centres all read these same keys. The toggles
 * also sync to the server (see lib/preferences-sync) so the
 * /api/notifications route can honour them too.
 */

export type NotificationPrefs = {
  bills: boolean;
  alerts: boolean;
  weekly: boolean;
};

export const NOTIF_KEYS = {
  bills: "finverse-notif-bills",
  alerts: "finverse-notif-alerts",
  weekly: "finverse-notif-weekly",
} as const;

export const NOTIF_DEFAULTS: NotificationPrefs = {
  bills: true,
  alerts: true,
  weekly: false,
};

export function readNotificationPrefs(): NotificationPrefs {
  const prefs: NotificationPrefs = { ...NOTIF_DEFAULTS };
  try {
    if (typeof window === "undefined") return prefs;
    for (const key of Object.keys(NOTIF_KEYS) as (keyof typeof NOTIF_KEYS)[]) {
      const value = window.localStorage.getItem(NOTIF_KEYS[key]);
      if (value !== null) prefs[key] = value === "true";
    }
  } catch {
    // Blocked storage: the defaults stand.
  }
  return prefs;
}

export type BillForNotification = {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
  paidTotal?: number;
};

export type BillNotification = {
  source: "bill";
  billId: string;
  billName: string;
  kind: "overdue" | "due-today" | "due-soon";
  dueDate: string;
  amountDue: number;
  /** Negative when overdue, 0 when due today. */
  daysUntilDue: number;
};

/** A fired price alert, as served by GET /api/market/alerts. */
export type FiredAlertForNotification = {
  id: string;
  symbol: string;
  name: string | null;
  alertDirection: "above" | "below" | null;
  alertPrice: number | null;
  currency?: string | null;
  firedAt: string | null;
};

export type PriceAlertNotification = {
  source: "price-alert";
  alertId: string;
  symbol: string;
  name: string | null;
  alertDirection: "above" | "below";
  alertPrice: number;
  // Null when the currency is unknown (B26) — never a guessed ₹.
  currency: string | null;
  firedAt: string;
};

export type BudgetNotification = {
  source: "budget";
  category: string;
  spent: number;
  limit: number;
};

export type DashboardNotification =
  BillNotification | PriceAlertNotification | BudgetNotification;

/** The merged notifications feed (item 18): alerts + bill reminders, newest first. */
export type NotificationFeedItem =
  | (BillNotification & { sortKey: string })
  | (PriceAlertNotification & { sortKey: string });

/**
 * Weekly summary (item 13): the "Weekly summary" toggle has no email
 * sender and no digest job, so it is an in-app view instead — this
 * week's real data, computed from the same bills, fired alerts and
 * transactions the feed uses. Spending compares the last 7 days
 * (today included) with the 7 days before them; expenses are
 * transactions with a negative amount.
 */
export type WeeklySummary = {
  /** Unpaid bills due within the window (overdue, today, next 7 days). */
  billsDue: { count: number; total: number };
  /** Alerts whose fired time falls in the last 7 days. */
  alertsFired: { count: number; symbols: string[] };
  /** Spending (expenses only) this 7-day block vs the previous one. */
  spentThisWeek: number;
  spentLastWeek: number;
};

export type TransactionForSummary = {
  amount: number;
  date: string;
};

export function buildWeeklySummary(
  bills: BillForNotification[],
  alerts: FiredAlertForNotification[],
  transactions: TransactionForSummary[],
  today: string,
): WeeklySummary {
  const due = billNotifications(bills, today);
  const todayCount = dayCount(today);
  const weekAgo = todayCount - 7;
  const twoWeeksAgo = todayCount - 14;
  const firedThisWeek = alerts.filter(
    (alert) =>
      alert.firedAt != null &&
      dayCount(alert.firedAt.slice(0, 10)) > weekAgo &&
      dayCount(alert.firedAt.slice(0, 10)) <= todayCount,
  );
  let spentThisWeek = 0;
  let spentLastWeek = 0;
  for (const transaction of transactions) {
    if (transaction.amount >= 0 || !transaction.date) continue;
    const day = dayCount(transaction.date);
    if (day > weekAgo && day <= todayCount)
      spentThisWeek += -transaction.amount;
    else if (day > twoWeeksAgo && day <= weekAgo)
      spentLastWeek += -transaction.amount;
  }
  return {
    billsDue: {
      count: due.length,
      total:
        Math.round(due.reduce((sum, bill) => sum + bill.amountDue, 0) * 100) /
        100,
    },
    alertsFired: {
      count: firedThisWeek.length,
      symbols: [...new Set(firedThisWeek.map((alert) => alert.symbol))],
    },
    spentThisWeek: Math.round(spentThisWeek * 100) / 100,
    spentLastWeek: Math.round(spentLastWeek * 100) / 100,
  };
}

export function buildNotificationFeed(
  bills: BillForNotification[],
  alerts: FiredAlertForNotification[],
  today: string,
  prefs: NotificationPrefs = NOTIF_DEFAULTS,
): NotificationFeedItem[] {
  const items: NotificationFeedItem[] = [
    ...(prefs.bills
      ? billNotifications(bills, today).map((n) => ({
          ...n,
          sortKey: n.dueDate,
        }))
      : []),
    ...(prefs.alerts
      ? priceAlertNotifications(alerts).map((n) => ({
          ...n,
          sortKey: n.firedAt.slice(0, 10),
        }))
      : []),
  ];
  // Overdue bills first, then newest alerts; stable by kind.
  return items.sort((a, b) => {
    const aOverdue = a.source === "bill" && a.kind === "overdue" ? 0 : 1;
    const bOverdue = b.source === "bill" && b.kind === "overdue" ? 0 : 1;
    if (aOverdue !== bOverdue) return aOverdue - bOverdue;
    return b.sortKey.localeCompare(a.sortKey);
  });
}

export function budgetNotifications(
  budgets: { name: string; spent: number; limit: number }[],
): BudgetNotification[] {
  return budgets
    .filter(
      ({ spent, limit }) =>
        limit > 0 &&
        Math.round(spent * 100) * 10 >= Math.round(limit * 100) * 9,
    )
    .map(({ name, spent, limit }) => ({
      source: "budget",
      category: name,
      spent,
      limit,
    }));
}

/**
 * Maps fired alerts to notifications. A row missing its direction,
 * target or fired time is dropped — a notification that cannot say
 * what crossed, or when, would be worse than none.
 */
export function priceAlertNotifications(
  alerts: FiredAlertForNotification[],
): PriceAlertNotification[] {
  return alerts
    .filter(
      (alert) =>
        (alert.alertDirection === "above" ||
          alert.alertDirection === "below") &&
        alert.alertPrice != null &&
        alert.firedAt != null,
    )
    .map((alert) => ({
      source: "price-alert" as const,
      alertId: alert.id,
      symbol: alert.symbol,
      name: alert.name,
      alertDirection: alert.alertDirection as "above" | "below",
      alertPrice: alert.alertPrice as number,
      currency: alert.currency ?? null,
      firedAt: alert.firedAt as string,
    }));
}

export const DUE_SOON_DAYS = 7;

function dayCount(date: string): number {
  return Math.floor(new Date(`${date}T00:00:00Z`).getTime() / 86400000);
}

export function billNotifications(
  bills: BillForNotification[],
  today: string,
): BillNotification[] {
  const todayCount = dayCount(today);
  return bills
    .map((bill) => {
      const paidTotal = bill.paidTotal ?? 0;
      const amountDue = Math.round((bill.amount - paidTotal) * 100) / 100;
      const daysUntilDue = dayCount(bill.dueDate) - todayCount;
      return { bill, amountDue, daysUntilDue };
    })
    .filter(
      ({ bill, amountDue, daysUntilDue }) =>
        // Unpaid (with a paise of tolerance for float dust) and due
        // within the window: overdue, today, or the next week.
        amountDue > 0.005 &&
        daysUntilDue <= DUE_SOON_DAYS &&
        bill.dueDate !== "",
    )
    .map(({ bill, amountDue, daysUntilDue }): BillNotification => ({
      source: "bill",
      billId: bill.id,
      billName: bill.name,
      kind:
        daysUntilDue < 0
          ? "overdue"
          : daysUntilDue === 0
            ? "due-today"
            : "due-soon",
      dueDate: bill.dueDate,
      amountDue,
      daysUntilDue,
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
