import assert from "node:assert/strict";
import test from "node:test";
import {
  billNotifications,
  budgetNotifications,
  buildNotificationFeed,
  buildWeeklySummary,
  priceAlertNotifications,
} from "../lib/notifications.ts";

const TODAY = "2026-11-23";

test("budget warnings start at exactly 90 percent and ignore unbudgeted categories", () => {
  assert.deepEqual(
    budgetNotifications([
      { name: "Food", spent: 0.9, limit: 1 },
      { name: "Travel", spent: 0.89, limit: 1 },
      { name: "Other", spent: 100, limit: 0 },
    ]),
    [{ source: "budget", category: "Food", spent: 0.9, limit: 1 }],
  );
});
function bill(overrides) {
  return {
    id: "bill-1",
    name: "Rent",
    amount: 1850.5,
    dueDate: "2026-11-24",
    ...overrides,
  };
}

test("a bill due tomorrow appears as due-soon", () => {
  const [notification] = billNotifications([bill()], TODAY);
  assert.deepEqual(notification, {
    source: "bill",
    billId: "bill-1",
    billName: "Rent",
    kind: "due-soon",
    dueDate: "2026-11-24",
    amountDue: 1850.5,
    daysUntilDue: 1,
  });
});

test("a bill due today appears as due-today", () => {
  const [notification] = billNotifications([bill({ dueDate: TODAY })], TODAY);
  assert.equal(notification.kind, "due-today");
  assert.equal(notification.daysUntilDue, 0);
});

test("an overdue bill appears as overdue with a negative day count", () => {
  const [notification] = billNotifications(
    [bill({ dueDate: "2026-11-21" })],
    TODAY,
  );
  assert.equal(notification.kind, "overdue");
  assert.equal(notification.daysUntilDue, -2);
});

test("the due-soon window ends after seven days", () => {
  const inWindow = billNotifications(
    [bill({ id: "in", dueDate: "2026-11-30" })],
    TODAY,
  );
  const outOfWindow = billNotifications(
    [bill({ id: "out", dueDate: "2026-12-01" })],
    TODAY,
  );
  assert.equal(inWindow.length, 1);
  assert.equal(outOfWindow.length, 0);
});

test("fully paid bills never appear, partially paid bills show the remainder", () => {
  const paid = billNotifications([bill({ paidTotal: 1850.5 })], TODAY);
  const partial = billNotifications([bill({ paidTotal: 850.5 })], TODAY);
  assert.equal(paid.length, 0);
  assert.equal(partial[0].amountDue, 1000);
});

test("notifications sort overdue first, then by due date", () => {
  const notifications = billNotifications(
    [
      bill({ id: "soon", name: "Soon", dueDate: "2026-11-26" }),
      bill({ id: "late", name: "Late", dueDate: "2026-11-20" }),
      bill({ id: "today", name: "Today", dueDate: TODAY }),
    ],
    TODAY,
  );
  assert.deepEqual(
    notifications.map((notification) => notification.billId),
    ["late", "today", "soon"],
  );
});

test("an empty bill list yields no notifications", () => {
  assert.deepEqual(billNotifications([], TODAY), []);
});

function firedAlert(overrides) {
  return {
    id: "watch-1",
    symbol: "RELIANCE.NS",
    name: "Reliance Industries Limited",
    alertDirection: "above",
    alertPrice: 2500,
    currency: "INR",
    firedAt: "2026-11-24T10:00:00.000Z",
    ...overrides,
  };
}

test("a fired alert maps to a price-alert notification", () => {
  const [notification] = priceAlertNotifications([firedAlert()]);
  assert.deepEqual(notification, {
    source: "price-alert",
    alertId: "watch-1",
    symbol: "RELIANCE.NS",
    name: "Reliance Industries Limited",
    alertDirection: "above",
    alertPrice: 2500,
    currency: "INR",
    firedAt: "2026-11-24T10:00:00.000Z",
  });
});

test("an alert without a currency stays currency-less instead of guessing INR (B26)", () => {
  const [notification] = priceAlertNotifications([
    firedAlert({ currency: null }),
  ]);
  assert.equal(notification.currency, null);
});

test("rows missing direction, target or fired time are dropped", () => {
  const notifications = priceAlertNotifications([
    firedAlert({ alertDirection: null }),
    firedAlert({ id: "watch-2", alertPrice: null }),
    firedAlert({ id: "watch-3", firedAt: null }),
    firedAlert({ id: "watch-4" }),
  ]);
  assert.deepEqual(
    notifications.map((notification) => notification.alertId),
    ["watch-4"],
  );
});

// Item 13 — the settings toggles gate the feed: bills off removes
// bill reminders, alerts off removes fired price alerts, both off
// leaves an empty feed. The default (no prefs passed) keeps both.
test("buildNotificationFeed honours the notification toggles", () => {
  const bills = [bill()];
  const alerts = [firedAlert()];
  const all = buildNotificationFeed(bills, alerts, TODAY);
  assert.deepEqual(
    all.map((item) => item.source),
    ["bill", "price-alert"],
  );
  assert.deepEqual(
    buildNotificationFeed(bills, alerts, TODAY, {
      bills: false,
      alerts: true,
      weekly: false,
    }).map((item) => item.source),
    ["price-alert"],
  );
  assert.deepEqual(
    buildNotificationFeed(bills, alerts, TODAY, {
      bills: true,
      alerts: false,
      weekly: false,
    }).map((item) => item.source),
    ["bill"],
  );
  assert.deepEqual(
    buildNotificationFeed(bills, alerts, TODAY, {
      bills: false,
      alerts: false,
      weekly: false,
    }),
    [],
  );
});

test("buildWeeklySummary counts this week's bills and alerts and compares spending with last week", () => {
  const summary = buildWeeklySummary(
    [
      bill({ id: "due", dueDate: "2026-11-25", amount: 100 }),
      bill({ id: "late", dueDate: "2026-11-20", amount: 50 }),
      bill({ id: "later", dueDate: "2026-12-05", amount: 999 }),
      bill({ id: "paid", dueDate: "2026-11-24", paidTotal: 1850.5 }),
    ],
    [
      firedAlert({ firedAt: "2026-11-22T10:00:00.000Z" }),
      firedAlert({
        id: "watch-old",
        symbol: "TCS.NS",
        firedAt: "2026-11-10T10:00:00.000Z",
      }),
    ],
    [
      { amount: -400, date: "2026-11-23" },
      { amount: -100, date: "2026-11-20" },
      { amount: -700, date: "2026-11-12" },
      { amount: 5000, date: "2026-11-23" },
    ],
    TODAY,
  );
  // Due (100) + overdue (50); the December bill and the paid bill
  // are out. One alert fired this week (the 10 Nov one is older).
  assert.deepEqual(summary.billsDue, { count: 2, total: 150 });
  assert.deepEqual(summary.alertsFired, {
    count: 1,
    symbols: ["RELIANCE.NS"],
  });
  // Last 7 days: 400 + 100; previous 7 days: 700. Income ignored.
  assert.equal(summary.spentThisWeek, 500);
  assert.equal(summary.spentLastWeek, 700);
});
