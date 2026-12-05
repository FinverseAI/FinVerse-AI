import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMonthlyPlan,
  cashCover30,
  crossedMilestone,
  goalPace,
  nextMilestone,
  rebalancePlan,
} from "../lib/planning.ts";
import { matchRule } from "../lib/category-rules.ts";

const emergencyGoal = {
  id: "goal-1",
  name: "Emergency fund",
  target_amount: "300000.00",
  target_date: "2027-06-30",
  priority: "high",
  saved_amount: "150000.00",
};

test("buildMonthlyPlan sums exactly to the surplus", () => {
  const plan = buildMonthlyPlan(27857, [
    { id: "emergency", label: "Emergency fund", amount: 10000 },
    { id: "goal", label: "Goa trip", amount: 12000 },
    { id: "investments", label: "Investments", amount: 5857 },
  ]);
  assert.equal(plan.total, 27857);
  assert.equal(plan.remainder, 0);
  assert.equal(plan.balanced, true);
});

test("buildMonthlyPlan reports the remainder when unbalanced", () => {
  const short = buildMonthlyPlan(27857, [
    { id: "emergency", label: "Emergency fund", amount: 10000 },
  ]);
  assert.equal(short.balanced, false);
  assert.equal(short.remainder, 17857);
  const over = buildMonthlyPlan(10000, [
    { id: "emergency", label: "Emergency fund", amount: 12000 },
  ]);
  assert.equal(over.balanced, false);
  assert.equal(over.remainder, -2000);
});

test("rebalancePlan puts the difference on the last allocation", () => {
  const rebalanced = rebalancePlan(27857, [
    { id: "emergency", label: "Emergency fund", amount: 10000 },
    { id: "goal", label: "Goa trip", amount: 12000 },
    { id: "investments", label: "Investments", amount: 1000 },
  ]);
  assert.equal(rebalanced[2].amount, 5857);
  assert.equal(buildMonthlyPlan(27857, rebalanced).balanced, true);
});

test("goalPace computes the monthly pace and projected date", () => {
  const today = new Date("2026-11-30T12:00:00");
  const pace = goalPace(emergencyGoal, today);
  assert.equal(pace.saved, 150000);
  assert.equal(pace.target, 300000);
  assert.equal(pace.remaining, 150000);
  assert.equal(pace.percent, 50);
  assert.equal(pace.verdict, "on track");
  // 7 months left (Dec–Jun): 150000 / 7 ≈ 21428.58 a month.
  assert.equal(pace.monthlyPace, 21428.58);
  assert.equal(pace.monthsLeft, 7);
  assert.equal(pace.projectedDate, "2027-06-30");
  // Skipping one month pushes completion out by one month.
  assert.equal(pace.skipOneMonthDate, "2027-07-30");
});

test("goalPace marks a passed deadline with money still needed as behind", () => {
  const pace = goalPace(
    { ...emergencyGoal, target_date: "2026-01-31" },
    new Date("2026-11-30T12:00:00"),
  );
  assert.equal(pace.verdict, "behind");
  assert.equal(pace.paceGap, 150000);
});

test("milestones: next is 75% at 50% saved, crossed is 50", () => {
  assert.deepEqual(nextMilestone(emergencyGoal), {
    percent: 75,
    amount: 225000,
  });
  assert.equal(crossedMilestone(emergencyGoal), 50);
  assert.equal(
    crossedMilestone({ ...emergencyGoal, saved_amount: "0.00" }),
    null,
  );
  assert.deepEqual(nextMilestone({ ...emergencyGoal, saved_amount: "0.00" }), {
    percent: 25,
    amount: 75000,
  });
});

test("cashCover30 totals the next 30 days and names the shortfall", () => {
  const today = new Date("2026-11-30T12:00:00");
  const bills = [
    { id: "b1", name: "Rent", amount: 21250, dueDate: "2026-12-01" },
    { id: "b2", name: "Electricity", amount: 1500, dueDate: "2026-12-15" },
    { id: "b3", name: "Old", amount: 9999, dueDate: "2026-11-01" },
    { id: "b4", name: "Later", amount: 5000, dueDate: "2027-02-01" },
  ];
  const cover = cashCover30(bills, 20000, 0, today);
  assert.equal(cover.dueTotal, 22750);
  assert.equal(cover.dueCount, 2);
  assert.equal(cover.covered, false);
  assert.equal(cover.projectedCash, -2750);
  assert.equal(cover.shortfall.bill.name, "Rent");
  assert.equal(cover.shortfall.gap, 1250);

  const covered = cashCover30(bills, 20000, 90000, today);
  assert.equal(covered.covered, true);
  assert.equal(covered.shortfall, null);
});

test("matchRule matches a merchant substring, case-insensitively", () => {
  const rules = [
    {
      id: "r1",
      merchant: "Zomato",
      category: "Food & Dining",
      createdAt: "2026-11-30T00:00:00.000Z",
    },
  ];
  assert.equal(matchRule(rules, "Zomato Order #123")?.id, "r1");
  assert.equal(matchRule(rules, "zomato")?.id, "r1");
  assert.equal(matchRule(rules, "Swiggy"), null);
  assert.equal(matchRule([], "Zomato"), null);
});

test("goalPace measures ahead/behind against the straight line from the start date", () => {
  const today = new Date("2026-11-30T12:00:00");
  // 365 days start → deadline; 153 days elapsed by 30 Nov 2026.
  // Expected on the line: ₹3,00,000 × 153/365 = ₹1,25,753.42.
  const lined = {
    id: "goal-1",
    name: "Emergency fund",
    target_amount: "300000.00",
    target_date: "2027-06-30",
    start_date: "2026-06-30",
    priority: "high",
    saved_amount: "150000.00",
  };
  const ahead = goalPace(lined, today);
  assert.equal(ahead.verdict, "ahead");
  assert.equal(ahead.paceGap, 24246.58);

  const behind = goalPace({ ...lined, saved_amount: "50000.00" }, today);
  assert.equal(behind.verdict, "behind");
  assert.equal(behind.paceGap, -75753.42);

  // Exactly on the line is on track: ₹3,65,000 × 153/365 = ₹1,53,000.
  const onTrack = goalPace(
    {
      ...lined,
      target_amount: "365000.00",
      saved_amount: "153000.00",
    },
    today,
  );
  assert.equal(onTrack.verdict, "on track");
  assert.equal(onTrack.paceGap, 0);

  // Reached stays ahead, whatever the line says.
  const reached = goalPace({ ...lined, saved_amount: "300000.00" }, today);
  assert.equal(reached.verdict, "ahead");
  assert.equal(reached.remaining, 0);
});

test("goalPace falls back to created_at, then to the old verdict without a start date", () => {
  const today = new Date("2026-11-30T12:00:00");
  // created_at stands in for a missing start_date.
  const fromCreated = goalPace(
    {
      id: "goal-1",
      name: "Emergency fund",
      target_amount: "300000.00",
      target_date: "2027-06-30",
      created_at: "2026-06-30T00:00:00.000Z",
      priority: "high",
      saved_amount: "150000.00",
    },
    today,
  );
  assert.equal(fromCreated.verdict, "ahead");
  assert.equal(fromCreated.paceGap, 24246.58);

  // No start date and no created_at: the old verdict — on track
  // while the deadline is ahead, behind with the ₹ still needed
  // once it has passed.
  const noStart = goalPace(emergencyGoal, today);
  assert.equal(noStart.verdict, "on track");
  assert.equal(noStart.paceGap, 0);
  const overdue = goalPace(
    { ...emergencyGoal, target_date: "2026-01-31" },
    today,
  );
  assert.equal(overdue.verdict, "behind");
  assert.equal(overdue.paceGap, 150000);
});
