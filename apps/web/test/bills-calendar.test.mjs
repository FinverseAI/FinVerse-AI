import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { bills, budgets, fakeActivity, stubGoals } from "./fixtures.mjs";
await register("./tsx-loader.mjs", import.meta.url);

const dash = "../app/(module-one)/dashboard";
const UpcomingBills = (await import(`${dash}/upcoming-bills.tsx`)).default;
const PlanningCards = (await import(`${dash}/planning-cards.tsx`)).default;
const { default: BillsCalendarDialog, calendarDays } = await import(
  `${dash}/bills-calendar-dialog.tsx`
);

const noop = () => {};

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

function renderUpcomingBills(props = {}) {
  return render(
    createElement(UpcomingBills, { activity: fakeActivity(bills), ...props }),
  );
}

function renderPlanningCards() {
  return render(
    createElement(PlanningCards, {
      budgets,
      goals: stubGoals,
      onManage: noop,
      onAdd: noop,
      onGoalSavedAmount: noop,
      loading: false,
      error: "",
      onRetry: noop,
    }),
  );
}

test("calendarDays lays out a Monday-first grid for the month", () => {
  // December 2026: 1 Dec is a Tuesday, so one blank cell, then 31 days.
  const december = calendarDays("2026-12");
  assert.equal(december.length, 32);
  assert.equal(december[0], null);
  assert.equal(december[1], "2026-12-01");
  assert.equal(december[31], "2026-12-31");
  // February 2027: 1 Feb is a Monday, so no blank cells, 28 days.
  const february = calendarDays("2027-02");
  assert.equal(february.length, 28);
  assert.equal(february[0], "2027-02-01");
  assert.equal(february[27], "2027-02-28");
});

test("UpcomingBills offers a View calendar action in the panel header", () => {
  const html = renderUpcomingBills();
  assert.match(html, /View calendar/);
  assert.match(html, /See all/);
  // Closed by default: no calendar dialog on the initial render.
  assert.doesNotMatch(html, /Bills calendar/);
});

test("the bills calendar dialog opens with month navigation and amounts on due days", () => {
  // Fixture bills straddle the month boundary (Broadband is due 2 days
  // ago), so drive the dialog from Electricity's month, which holds
  // two of the three fixture bills.
  const month = bills[0].dueDate.slice(0, 7);
  const html = renderUpcomingBills({
    initialCalendarOpen: true,
    initialCalendarMonth: month,
  });
  assert.match(html, /Bills calendar/);
  assert.match(html, /Previous month/);
  assert.match(html, /Next month/);
  const label = new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
  assert.ok(html.includes(label), `expected the month label ${label}`);
  // Amounts are marked on their due days (Electricity ₹2,400).
  assert.match(html, /Electricity/);
  assert.match(html, /₹2,400/);
  // Hint shown until a day is picked.
  assert.match(html, /Select a day to see the bills due on it/);
});

test("clicking a day in the calendar lists that day's bills", () => {
  const month = bills[0].dueDate.slice(0, 7);
  const dueDay = bills[0].dueDate; // Electricity
  const html = renderUpcomingBills({
    initialCalendarOpen: true,
    initialCalendarMonth: month,
    initialCalendarDay: dueDay,
  });
  assert.match(html, /Bills due /);
  assert.match(html, /Electricity/);
  assert.match(html, /₹2,400/);
  // The other bills are not in the selected-day list.
  const listSection = html.slice(html.indexOf("Bills due "));
  assert.doesNotMatch(listSection, /Broadband/);
  assert.doesNotMatch(listSection, /One-off repair/);
});

test("a day with no bills says so instead of listing anything", () => {
  const month = bills[0].dueDate.slice(0, 7);
  const dueInMonth = new Set(
    bills
      .filter((bill) => bill.dueDate.startsWith(`${month}-`))
      .map((bill) => bill.dueDate),
  );
  let emptyDay = "";
  for (let day = 1; day <= 28; day++) {
    const candidate = `${month}-${String(day).padStart(2, "0")}`;
    if (!dueInMonth.has(candidate)) {
      emptyDay = candidate;
      break;
    }
  }
  assert.ok(emptyDay, "expected a bill-free day in the month");
  const html = renderUpcomingBills({
    initialCalendarOpen: true,
    initialCalendarMonth: month,
    initialCalendarDay: emptyDay,
  });
  assert.match(html, /No bills due on /);
});

test("the bills calendar dialog is read-only: no pay, edit or add affordance", () => {
  const html = render(
    createElement(BillsCalendarDialog, {
      bills,
      initialMonth: bills[0].dueDate.slice(0, 7),
      onClose: noop,
    }),
  );
  assert.match(html, /Bills calendar/);
  assert.match(html, /Read-only calendar/);
  assert.doesNotMatch(html, /Record a payment/);
  assert.doesNotMatch(html, /Add bill/);
  assert.doesNotMatch(html, /Edit /);
  assert.doesNotMatch(html, /Remove /);
});

test("bill rows are labelled as calendar openers", () => {
  const html = renderUpcomingBills();
  assert.match(html, /View Electricity in the bills calendar/);
  assert.match(html, /View Broadband in the bills calendar/);
  // The existing per-bill actions are still there.
  assert.match(html, /Record a payment for Electricity/);
  assert.match(html, /Edit Electricity/);
  assert.match(html, /Remove Electricity/);
});

test("goal cards link to their detail page, every goal the same way", () => {
  const html = renderPlanningCards();
  assert.match(html, /href="\/goals\/goal-1"/);
  assert.match(html, /href="\/goals\/goal-2"/);
  assert.match(html, /View details for Emergency fund/);
  assert.match(html, /View details for New laptop/);
  // The card content is inside the link.
  const emergencyLink = html.slice(html.indexOf('href="/goals/goal-1"'));
  assert.match(emergencyLink, /Emergency fund/);
  // The action buttons still render outside the link.
  assert.match(html, /Add savings/);
  assert.match(html, /History/);
});
