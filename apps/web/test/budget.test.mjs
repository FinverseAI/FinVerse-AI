import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  allocateBudget,
  budgetCategories,
  budgetPlan,
} from "../lib/onboarding.ts";
import { profileInput } from "../lib/profile.ts";

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const split = Object.fromEntries(budgetCategories.map(({ id }) => [id, 0]));

test("an unassigned budget does not allocate phantom paise", () => {
  assert.ok(
    Object.values(allocateBudget("100.01", split)).every(
      (value) => value === 0,
    ),
  );
});

test("allocation preserves every paise and uses a stable tie break", () => {
  const portions = { ...split, food: 33, rent: 33, investments: 34 };
  const amounts = allocateBudget("0.05", portions);
  assert.equal(
    Object.values(amounts).reduce((sum, value) => sum + value, 0),
    5,
  );
  assert.equal(amounts.food, 2);
  assert.equal(amounts.rent, 1);
  assert.equal(amounts.investments, 2);
});

test("income changes recalculate fixed expenses, variable expenses and savings together", () => {
  const portions = { ...split, food: 20, bills: 10, rent: 40, investments: 30 };
  assert.deepEqual(budgetPlan("1000.01", portions), {
    budget_split: portions,
    fixed_expenses: "500.01",
    variable_expenses: "200.00",
    monthly_savings_target: "300.00",
  });
});

test("onboarding submit shows the split-derived fixed expenses, not the separately entered total", () => {
  // The backend recomputes fixed/variable from the budget split and
  // ignores submitted values, so the outcome screen must show the
  // plan's figures — the old submit() overrode them with the
  // separately entered fixed total, and the screen disagreed with
  // what was actually stored.
  const form = readSource("app/(module-one)/onboarding/onboarding-form.tsx");
  assert.match(form, /const fixed = Number\(plan\.fixed_expenses\);/);
  assert.doesNotMatch(form, /fixed_expenses: fixed\.toFixed\(2\)/);
  assert.doesNotMatch(form, /variable_expenses: Math\.max\(/);
});

test("legacy nullable onboarding fields are omitted from profile updates", () => {
  const input = profileInput({
    profile: { payday: null, budget_split: null, monthly_income: "100" },
    goals: [],
    onboarding_completed: true,
  });
  assert.equal(Object.hasOwn(input, "payday"), false);
  assert.equal(Object.hasOwn(input, "budget_split"), false);
  assert.equal(input.monthly_income, "100");
});
