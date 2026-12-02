import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { budgets, stubGoals, stubProfile } from "./fixtures.mjs";
import { goalAskContext } from "../lib/ai.ts";
import {
  monthlyCashFlow,
  shiftMonth,
} from "../app/(module-one)/dashboard/spending-data.ts";

await register("./tsx-loader.mjs", import.meta.url);

const root = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.join(root, "..");
const readSource = (rel) => readFileSync(path.join(webRoot, rel), "utf8");
const render = (element) => renderToString(element);
const noop = () => {};

const dash = "../app/(module-one)/dashboard";
const BudgetStatusStrip = (await import(`${dash}/budget-status-strip.tsx`))
  .default;
const TrackerOverview = (await import(`${dash}/tracker-overview.tsx`)).default;

// A1 — "Explain my score" on /readiness: the old dashboard
// ReadinessCard's explain flow, moved to the readiness page when the
// card was removed by the 1 Dec restructure.
test("A1: readiness page explains the score through the existing route with citations", () => {
  const source = readSource("app/readiness/readiness-view.tsx");
  assert.match(source, /Explain my score/);
  assert.match(source, /\/api\/ai\/explain-readiness/);
  assert.match(source, /\/api\/ai\/status/);
  assert.match(source, /AI explanations aren't set up yet/);
  assert.match(source, /VerificationNote/);
  assert.match(source, /Evidence/);
  assert.match(source, /id="readiness-explain"/);
  assert.match(source, /data-fv-card="Explain my score"/);
  assert.match(source, /isAiChatResponse/);
});

// A2 — budget status at a glance: every category's spent vs limit,
// the total row, and the status labels, from the same figures the
// dashboard already computes.
test("A2: BudgetStatusStrip shows every category spent vs limit with its status", () => {
  const html = render(
    createElement(BudgetStatusStrip, {
      budgets,
      month: "2026-12",
      onManage: noop,
    }),
  );
  // renderToString inserts <!-- --> between JSX text expressions —
  // flatten them so the assertions read the visible text.
  const flat = html.replace(/<!-- -->/g, "");
  // Fixture budgets: Rent 25000/25500, Groceries 9000/13500,
  // Food & Dining 8200/9000.
  assert.match(flat, /Rent/);
  assert.match(flat, /Groceries/);
  assert.match(flat, /Food &amp; Dining/);
  assert.match(flat, /₹25,000\.00 \/ ₹25,500\.00/);
  assert.match(flat, /₹9,000\.00 \/ ₹13,500\.00/);
  assert.match(flat, /₹8,200\.00 \/ ₹9,000\.00/);
  // Total row: 42200 of 48000.
  assert.match(flat, /₹42,200\.00 of ₹48,000\.00/);
  // Rent 98% and Food & Dining 91% are Watch; Groceries 67% On track.
  assert.match(flat, /Watch/);
  assert.match(flat, /On track/);
  assert.match(flat, /Manage budgets/);
  assert.match(flat, /December 2026/);
});

test("A2: dashboard renders the strip from the selected month's budgets", () => {
  const source = readSource("app/(module-one)/dashboard/dashboard.tsx");
  assert.match(source, /<BudgetStatusStrip/);
  assert.match(source, /budgets=\{currentBudgets\}/);
});

// A3 — "Vs previous period" on Top spending: the previous month's
// total comes from the same transactions, one month back.
test("A3: previous-month expenses come from the shared monthlyCashFlow helper", () => {
  const rows = [
    { amount: -50000, date: "2026-11-15" },
    { amount: 100000, date: "2026-11-01" },
    { amount: -62143, date: "2026-12-05" },
    { amount: 90000, date: "2026-12-01" },
  ];
  assert.equal(shiftMonth("2026-12", -1), "2026-11");
  assert.equal(monthlyCashFlow(rows, "2026-11").expenses, 50000);
  assert.equal(monthlyCashFlow(rows, "2026-12").expenses, 62143);
  const delta = ((62143 - 50000) / 50000) * 100;
  assert.equal(delta.toFixed(2), "24.29");
});

test("A3: Top spending shows the Vs previous period line for the real totals", () => {
  const props = {
    month: "2026-12",
    currentMonth: "2026-12",
    onMonth: noop,
    profile: stubProfile,
    transactions: [
      {
        id: "nov-expense",
        date: "2026-11-15",
        name: "Groceries",
        category: "Groceries",
        amount: -50000,
      },
      {
        id: "nov-income",
        date: "2026-11-01",
        name: "Salary",
        category: "Income",
        amount: 100000,
      },
      {
        id: "dec-expense",
        date: "2026-12-05",
        name: "Groceries",
        category: "Groceries",
        amount: -62143,
      },
      {
        id: "dec-income",
        date: "2026-12-01",
        name: "Salary",
        category: "Income",
        amount: 90000,
      },
    ],
    goals: stubGoals,
    loading: false,
    error: "",
    onRetry: noop,
  };
  const html = render(createElement(TrackerOverview, props));
  const flat = html.replace(/<!-- -->/g, "");
  assert.match(flat, /Vs November: ₹50,000\.00 · \+24\.29%/);
});

// A3b — the date-range picker on /transactions already exists (From/To
// inputs wired to the filter): lock it in rather than rebuilding it.
test("A3b: transactions page has a working From/To date-range picker", () => {
  const source = readSource("app/transactions/transactions-view.tsx");
  assert.match(source, /aria-label="From date"/);
  assert.match(source, /aria-label="To date"/);
  assert.match(source, /if \(fromDate && item\.date < fromDate\) return false/);
  assert.match(source, /if \(toDate && item\.date > toDate\) return false/);
  assert.match(source, /Clear filters/);
});

// A4 — per-goal "Ask AI about this goal": the goal's own figures as
// chat context, with the old button's wording as the prefill.
test("A4: goalAskContext carries the goal's figures and the old question", () => {
  const detail = goalAskContext({
    name: "Emergency fund",
    saved: "₹1,50,000",
    target: "₹3,00,000",
    remaining: "₹1,50,000",
    deadline: "30 June 2027",
  });
  assert.equal(
    detail.prefill,
    "How can I reach my savings goal: Emergency fund? I have saved ₹1,50,000 of ₹3,00,000, ₹1,50,000 to go, target 30 June 2027.",
  );
  assert.equal(
    detail.contextLine,
    "Goal · Emergency fund · saved ₹1,50,000 of ₹3,00,000 · ₹1,50,000 to go",
  );
  assert.deepEqual(detail.questions, [
    "How can I reach my savings goal: Emergency fund?",
  ]);
});

test("A4: goal detail page dispatches the goal context and opens the chat", () => {
  const source = readSource("app/goals/[id]/goal-view.tsx");
  assert.match(source, /Ask AI about this goal/);
  assert.match(source, /finverse:ask-context/);
  assert.match(source, /goalAskContext\(/);
  assert.match(source, /openChat\(\)/);
  // Hidden once the goal is reached, as the old button was.
  assert.match(source, /pace\.remaining > 0 &&/);
});
