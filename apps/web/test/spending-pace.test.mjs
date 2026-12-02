import assert from "node:assert/strict";
import test from "node:test";
import { spendingPace } from "../lib/spending-pace.ts";

test("current month: pace from days elapsed, projected to month-end", () => {
  // December 2026, today is the 2nd: ₹21,598 + ₹17,869 + ₹11,300 +
  // ₹5,660 + ₹4,248 + ₹1,468 = ₹62,143 spent; budget ₹72,250.
  const pace = spendingPace({
    spent: 62143,
    budget: 72250,
    month: "2026-12",
    today: "2026-12-02",
  });
  assert.equal(pace.state, "current");
  assert.equal(pace.daysInMonth, 31);
  assert.equal(pace.daysElapsed, 2);
  assert.equal(pace.dailyPace, 62143 / 2);
  assert.equal(pace.projected, (62143 / 2) * 31);
  assert.ok(
    pace.overBudget !== null && pace.overBudget > 0,
    "projected exceeds the budget",
  );
  assert.equal(pace.overBudget, (62143 / 2) * 31 - 72250);
});

test("current month under budget projects under budget", () => {
  const pace = spendingPace({
    spent: 2000,
    budget: 72250,
    month: "2026-12",
    today: "2026-12-02",
  });
  assert.ok(pace.overBudget !== null && pace.overBudget < 0);
});

test("past month: projection is the actual total, full month elapsed", () => {
  const pace = spendingPace({
    spent: 50000,
    budget: 60000,
    month: "2026-11",
    today: "2026-12-02",
  });
  assert.equal(pace.state, "past");
  assert.equal(pace.daysInMonth, 30);
  assert.equal(pace.daysElapsed, 30);
  assert.equal(pace.projected, 50000);
  assert.equal(pace.overBudget, -10000);
});

test("future month: nothing spent, no pace yet", () => {
  const pace = spendingPace({
    spent: 0,
    budget: 60000,
    month: "2027-01",
    today: "2026-12-02",
  });
  assert.equal(pace.state, "future");
  assert.equal(pace.daysElapsed, 0);
  assert.equal(pace.dailyPace, null);
  assert.equal(pace.projected, null);
  assert.equal(pace.overBudget, null);
});

test("February has 28 days in 2026", () => {
  const pace = spendingPace({
    spent: 28000,
    budget: 30000,
    month: "2026-02",
    today: "2026-12-02",
  });
  assert.equal(pace.daysInMonth, 28);
});
