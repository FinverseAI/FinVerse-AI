// Phase 3 — Forest & Volt money pages: the rebuilt pages render the
// spec's shapes from the real fixtures, and the §7 fixes hold
// numerically. Render tests use renderToString, so anything that only
// appears after a client fetch (the transactions table rows, the
// readiness score hero) is covered by the source-level agreement
// checks below plus the live walkthrough — never by a faked number.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import {
  budgets,
  currentMonth,
  stubGoals,
  stubProfile,
  stubProfileData,
  transactions,
} from "./fixtures.mjs";
await register("./tsx-loader.mjs", import.meta.url);

const { ToastProvider } = await import("../lib/toast.tsx");

// A4 restore (2 Dec 2026): GoalView opens the global AI chat via
// useAiChat, which throws outside the provider the root layout
// renders — wrap the render here, as the LandingPage test does.
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");

const render = (element) => renderToString(element);
const dash = "../app/(module-one)/dashboard";
const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const Dashboard = (await import(`${dash}/dashboard.tsx`)).default;
const { UpiReceiptWidget, BudgetGaugeWidget, NetFlowWidget } = await import(
  `${dash}/widgets-strip.tsx`
);
const TransactionsView = (
  await import("../app/transactions/transactions-view.tsx")
).default;
const FinanceInsights = (await import(`${dash}/finance-insights.tsx`)).default;
const TrackerOverview = (await import(`${dash}/tracker-overview.tsx`)).default;
const { shiftMonth } = await import(`${dash}/spending-data.ts`);
const BillsView = (await import("../app/bills/bills-view.tsx")).default;
const GoalsView = (await import("../app/goals/goals-view.tsx")).default;
const GoalView = (await import("../app/goals/[id]/goal-view.tsx")).default;
const PlanningView = (await import("../app/planning/planning-view.tsx"))
  .default;
const { defaultPlanAllocations } = await import("../lib/planning.ts");
const { ADD_ACTIONS } = await import("../lib/nav-prefs.ts");
const { displayReadiness } = await import("../lib/readiness-client.ts");
const { trackerData } = await import(`${dash}/tracker-data.ts`);
const { budgetsWithSpending } = await import(`${dash}/spending-data.ts`);
const { profileTotals, netWorth } = await import("../lib/profile.ts");
const { guestBills, guestTransactions } = await import("../lib/guest.ts");
const { todayIst } = await import("../lib/market.ts");

test("dashboard hero shows the net worth derivation with separate pots, never one mixed total", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  assert.match(html, /Your money/);
  assert.match(html, /Net worth/);
  // Phase 6: the net worth is cash + holdings at CURRENT value − debt.
  // Stub profile: ₹1,50,000 saved, ₹50,000 reported invested. At
  // current value ₹50,000 the total is ₹2,00,000; a ₹5,000 gain moves
  // it to ₹2,05,000 — the cost-basis total is not the basis.
  assert.equal(netWorth(stubProfile, 50000), 200000);
  assert.equal(netWorth(stubProfile, 55000), 205000);
  // In this SSR render the portfolio summary has not loaded yet, so
  // the hero honestly shows the figure as unknown ("…") instead of
  // a cost-basis stand-in; the pots still render separately.
  assert.match(html, /…/);
  assert.doesNotMatch(html, /₹2,00,000/);
  for (const pot of ["Spendable", "Invested", "Goals"]) {
    assert.ok(html.includes(pot), `expected the hero to show ${pot}`);
  }
  // Goals pot = sum saved across the stub goals; the Invested pot
  // waits for the priced holdings, so it shows "…" here.
  assert.match(html, /₹1,90,000/);
  // Fix 2: the derivation under the total spells out the same values
  // netWorth() uses — Savings + Holdings − Debt — with the holdings
  // term honestly unknown ("…") while the summary loads, and the
  // pots carry notes saying why they never add up to the total.
  assert.match(html, /Savings ₹1,50,000\.00/);
  assert.match(html, /Holdings …/);
  assert.match(html, /Debt ₹0\.00/);
  assert.match(html, /different views of the same money/);
  assert.match(html, /held within savings/);
  assert.match(html, /holdings at their current value/);
  assert.match(html, /Add money/);
});

test("the Invested pot shows ₹0.00 for a non-investing profile, not “–” (audit fix 7)", () => {
  // The derivation beside the pots already showed "Holdings ₹0.00"
  // for a non-investor (netWorth adds ₹0 for them); the pot itself
  // showed "–" because it read the raw holdings value, null for a
  // non-investor. Rendered with the summary settled, the pot agrees.
  const html = render(
    createElement(TrackerOverview, {
      month: currentMonth(),
      currentMonth: currentMonth(),
      onMonth: () => {},
      profile: { ...stubProfile, already_investing: false },
      transactions,
      goals: stubGoals,
      loading: false,
      error: "",
      onRetry: () => {},
      holdingsValue: null,
      holdingsLoading: false,
    }),
  );
  assert.match(html, /Invested<\/dt><dd[^>]*>₹0\.00<\/dd>/);
  assert.match(html, /Holdings ₹0\.00/);
});

test("finance insights headline compares ALL spending with last month, not just food (audit fix 2)", () => {
  const today = todayIst();
  const month = today.slice(0, 7);
  const previous = shiftMonth(month, -1);
  // Food fell by half, but a big transport bill makes overall
  // spending 175% higher — the headline must say 175% (overall),
  // and only the food tile may say 50% lower.
  const items = [
    {
      id: "n1",
      name: "Swiggy",
      category: "Food & Dining",
      amount: -500,
      date: `${month}-01`,
    },
    {
      id: "n2",
      name: "Cab",
      category: "Transport",
      amount: -5000,
      date: `${month}-01`,
    },
    {
      id: "n3",
      name: "Swiggy",
      category: "Food & Dining",
      amount: -1000,
      date: `${previous}-01`,
    },
    {
      id: "n4",
      name: "Cab",
      category: "Transport",
      amount: -1000,
      date: `${previous}-01`,
    },
  ];
  const html = render(
    createElement(FinanceInsights, {
      month,
      today,
      transactions: items,
      budgets: [],
      available: true,
    }),
  );
  assert.match(html, /175%/);
  assert.match(html, /Transport/);
  // The tile's JSX expressions render with <!-- --> separators, so
  // match the fragments rather than one contiguous string.
  assert.match(
    html,
    /Food spending was[\s\S]{0,40}50% lower[\s\S]{0,40}the same period last month/,
  );
});

test("dashboard renders the numbered sections like an index", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  for (const id of ["bills-due", "goals", "financial-insights"]) {
    assert.ok(html.includes(`id="${id}"`), `expected section ${id}`);
  }
  for (const title of [
    "Bills &amp; transactions",
    "Goals at a glance",
    "Financial insights",
  ]) {
    assert.ok(html.includes(title), `expected section ${title}`);
  }
  assert.match(html, /data-fv-section="Money in &amp; out"/);
});

test("dashboard widgets render in their own sections with Replay controls", () => {
  // Dashboard reorganisation (1 Dec 2026): the old unlabelled strip
  // is gone — each widget lives in the numbered section it belongs
  // to, with its own Replay control and its own loading gate.
  const receipt = render(
    createElement(UpiReceiptWidget, {
      transactions,
      month: currentMonth(),
      loading: false,
    }),
  );
  assert.match(receipt, /Latest transaction · UPI receipt/);
  assert.match(receipt, /Swiggy dinner|Metro recharge|Monthly salary/);
  const gauge = render(
    createElement(BudgetGaugeWidget, { budgets, loading: false }),
  );
  assert.match(gauge, /Monthly budget/);
  const flow = render(
    createElement(NetFlowWidget, { transactions, loading: false }),
  );
  assert.match(flow, /Portfolio · net flow/);
  // One Replay control per widget.
  const replays =
    (receipt.match(/Replay/g) ?? []).length +
    (gauge.match(/Replay/g) ?? []).length +
    (flow.match(/Replay/g) ?? []).length;
  assert.equal(replays, 3);
  // Each widget hides while its data loads (the old strip did the same
  // as a whole).
  assert.equal(
    render(
      createElement(UpiReceiptWidget, {
        transactions,
        month: currentMonth(),
        loading: true,
      }),
    ),
    "",
  );
  assert.equal(
    render(createElement(BudgetGaugeWidget, { budgets, loading: true })),
    "",
  );
  assert.equal(
    render(createElement(NetFlowWidget, { transactions, loading: true })),
    "",
  );
});

test("transactions page has the pill filters, the deep-linked Add action, and the rules link", () => {
  const html = render(
    createElement(
      ToastProvider,
      null,
      createElement(TransactionsView, {
        profileData: stubProfileData,
        initialMonth: currentMonth(),
      }),
    ),
  );
  for (const label of ["All", "Income", "Expense", "Invested"]) {
    assert.ok(html.includes(label), `expected the type filter ${label}`);
  }
  assert.match(html, /href="\/dashboard\?dialog=transaction"/);
  assert.match(html, /Categorisation rules/);
  // Rows arrive from the API after mount, so SSR honestly shows loading.
  assert.match(html, /Loading transactions…/);
  // Audit fix 3: the print/CSV summary's category table is spending
  // only — income used to be mixed in, so "Income" could top it.
  const view = readSource("app/transactions/transactions-view.tsx");
  assert.match(
    view,
    /const byCategory = new Map<string, number>\(\);[\s\S]*?if \(item\.amount >= 0\) continue;/,
  );
});

test("bills page renders the proof strip and the Add-bill dialog with real fields", () => {
  const html = render(
    createElement(BillsView, {
      profileData: stubProfileData,
      initialMonth: currentMonth(),
    }),
  );
  for (const label of [
    "Overdue",
    "Due in 7 days",
    "Due in 30 days",
    "Next bill",
  ]) {
    assert.ok(html.includes(label), `expected the proof strip ${label}`);
  }
  assert.match(html, /Add bill/);
  const adding = render(
    createElement(BillsView, {
      profileData: stubProfileData,
      initialMonth: currentMonth(),
      initialAdd: true,
    }),
  );
  for (const field of ["Bill name", "Amount", "Due date", "Auto-pay"]) {
    assert.ok(
      adding.includes(field),
      `expected the Add-bill dialog to show ${field}`,
    );
  }
  // Audit fix 1: the calendar empty state's "Add a bill" opens the
  // Add-bill dialog — it used to only switch to the list view, even
  // though its copy promises the bill appears on its due date here.
  const billsView = readSource("app/bills/bills-view.tsx");
  assert.match(billsView, /onAdd=\{\(\) => setAddOpen\(true\)\}/);
});

test("goals page shows liquid gauges with floored percentages", () => {
  const html = render(
    createElement(GoalsView, { profileData: stubProfileData }),
  );
  assert.match(html, /Total saved/);
  assert.match(html, /₹1,90,000/);
  assert.match(html, /Emergency fund savings progress: 50% funded/);
  assert.match(html, /New laptop savings progress: 33% funded/);
  // 12 Dec 2026: the reserved-money subtitle was removed.
  assert.doesNotMatch(html, /never counted as spendable/);
});

test("goal detail hero stats sit below the ring on narrow screens (Phase 6)", () => {
  const goal = stubGoals.find((entry) => entry.name === "Emergency fund");
  const html = render(
    createElement(AiChatProvider, null, createElement(GoalView, { goal })),
  );
  assert.match(html, /Target/);
  assert.match(html, /₹3,00,000/);
  assert.match(html, /₹1,50,000/);
  // Beside the 148px ring the two stat columns are ~61px wide at
  // 390px and the 24px serif amounts overflow their cells, overlap
  // and push the page 8px wide — so the grid takes its own row below
  // the ring on mobile and sits beside it, four across, from sm up.
  assert.match(html, /basis-full/);
  assert.match(html, /sm:basis-0 sm:grid-cols-4/);
});

test("rules API forwards to the live backend store, translating merchantPattern (audit fix 9)", () => {
  const route = readSource("app/api/transactions/rules/route.ts");
  assert.match(route, /export async function GET/);
  assert.match(route, /export async function POST/);
  // The Rules page bulk-saves with PUT — the old stub had no PUT, so
  // every edit 405'd.
  assert.match(route, /export async function PUT/);
  assert.match(route, /forwardApiRequest/);
  // The frontend speaks `merchant`, the backend speaks
  // `merchantPattern` — the route translates both ways.
  assert.match(route, /merchantPattern/);
  assert.match(route, /toClientRule/);
  // Guests stay on device-local rules: the guest branch still answers
  // a non-array body, which the page reads as "no server rules".
  assert.match(route, /\{ supported: false \}/);
  // The page only treats an array body as server rules, and its
  // local-storage note now says the server couldn't be reached — the
  // "isn't live yet" copy was true only of the old stub.
  const view = readSource("app/transactions/rules/rules-view.tsx");
  assert.match(view, /if \(Array\.isArray\(data\)\)/);
  assert.match(view, /couldn&rsquo;t be reached/);
  assert.doesNotMatch(view, /isn&rsquo;t live yet/);
  // The drawer saves to the server first and mirrors the created
  // server rule locally (for the "Rule applied" tag); a 409 never
  // stacks a local copy on top of the server one.
  const drawer = readSource("app/transactions/transaction-drawer.tsx");
  assert.match(drawer, /activityRequest<CategoryRule>/);
  assert.match(drawer, /saveLocalRules\(\[\.\.\.existing, created\]\)/);
  assert.match(drawer, /error\.status === 409/);
});

test("planning merges the emergency and top-goal slices into one Emergency fund row (§7 #5)", () => {
  const surplus = profileTotals(stubProfile).surplus;
  assert.equal(surplus, 20000);
  const topGoal = stubGoals[0];
  assert.equal(topGoal.name, "Emergency fund");
  const rows = defaultPlanAllocations(surplus, topGoal, 0);
  const emergencyRows = rows.filter((row) => row.label === "Emergency fund");
  assert.equal(emergencyRows.length, 1);
  // 35% of 20,000 (7,000) + 45% of 20,000 (9,000) in one row.
  assert.equal(emergencyRows[0].amount, 16000);
  assert.equal(
    rows.reduce((sum, row) => sum + row.amount, 0),
    surplus,
  );

  const html = render(
    createElement(PlanningView, { profileData: stubProfileData }),
  );
  assert.match(html, /Income/);
  assert.match(html, /Surplus/);
  assert.match(html, /Review your plan/);
  assert.match(html, /How we plan your month/);
  // The rendered plan carries the merged amount, never the two slices.
  assert.match(html, /value="16000"/);
  assert.doesNotMatch(html, /value="7000"/);
  assert.doesNotMatch(html, /value="9000"/);
});

test("guest demo fixtures use the IST month, so the demo month matches the pages (§7 #9)", () => {
  const month = todayIst().slice(0, 7);
  const transactions = guestTransactions();
  const salary = transactions.find((tx) => tx.id === "guest-tx-salary");
  assert.ok(salary, "expected the guest salary transaction");
  assert.ok(
    salary.date.startsWith(`${month}-`),
    `expected the salary in the IST month ${month}, got ${salary.date}`,
  );
  assert.ok(
    transactions.filter((tx) => tx.date.startsWith(`${month}-`)).length > 10,
    "expected the current-month guest transactions to land in the IST month",
  );
  // Bills sit around today (a couple overdue, the rest upcoming).
  const today = todayIst();
  const toDays = (key) =>
    Math.round(
      (new Date(`${key}T12:00:00`).getTime() -
        new Date(`${today}T12:00:00`).getTime()) /
        86400000,
    );
  for (const bill of guestBills()) {
    assert.ok(
      Math.abs(toDays(bill.dueDate)) <= 31,
      `expected ${bill.name} due near today, got ${bill.dueDate}`,
    );
  }
});

test("Add-money actions deep-link to the forms (§7 #7, Phase 1 follow-up)", () => {
  const byLabel = new Map(ADD_ACTIONS.map((item) => [item.label, item.href]));
  assert.equal(byLabel.get("Add transaction"), "/dashboard?dialog=transaction");
  assert.equal(byLabel.get("Add bill"), "/bills?add=bill");
  assert.equal(byLabel.get("Add goal"), "/goals?add=goal");
  // The dashboard page maps ?dialog= to the dialog it opens on load,
  // and the dashboard opens that dialog from the prop.
  const page = readSource("app/(module-one)/dashboard/page.tsx");
  assert.ok(page.includes("initialDialog"));
  // Item 6 (command palette): "edit-transaction" IS whitelisted now —
  // the palette supplies the record id (?dialog=edit-transaction&id=…),
  // so the dialog opens with the transaction selected instead of
  // empty. "remove-transaction" stays out: a bare URL cannot supply
  // the confirmation context, and removal is only offered from the
  // transactions list.
  assert.ok(page.includes("edit-transaction"));
  assert.ok(page.includes("initialRecordId"));
  assert.doesNotMatch(page, /remove-transaction/);
  const dashboard = readSource("app/(module-one)/dashboard/dashboard.tsx");
  assert.ok(dashboard.includes("initialDialog"));
  assert.ok(dashboard.includes("setDialog(initialDialog"));
});

test("readiness score is one deterministic value on both screens (§7 #1)", () => {
  const assessment = {
    available: true,
    score: 84,
    band: "Ready",
    scale: 100,
    maxScore: 100,
    asOf: "2026-12-01T00:00:00.000Z",
    stale: false,
    factors: [],
  };
  assert.equal(displayReadiness(assessment).score, 84);
  assert.equal(displayReadiness(assessment).band, "Ready");
  // Both screens read the same hook — no second calculation exists.
  for (const file of [
    "app/(module-one)/dashboard/readiness-card.tsx",
    "app/readiness/readiness-view.tsx",
  ]) {
    const source = readSource(file);
    assert.ok(source.includes("useReadiness"), `${file} must use useReadiness`);
    assert.ok(
      source.includes("Educational only"),
      `${file} must carry the educational-not-advice note`,
    );
  }
});

test("Expense Breakdown and Budget status read the same month's transactions (§7 #2)", () => {
  const month = currentMonth();
  const data = trackerData(transactions, stubProfile, month);
  const foodGroup = data.groups.find((group) => group.label === "Food");
  // Food group = Food & Dining + Groceries, from this month's expenses.
  const foodDining = transactions
    .filter(
      (item) =>
        item.category === "Food & Dining" &&
        item.amount < 0 &&
        item.date.startsWith(`${month}-`),
    )
    .reduce((sum, item) => sum - item.amount, 0);
  assert.equal(foodGroup.total, foodDining);
  const withSpending = budgetsWithSpending(budgets, transactions, new Date());
  const foodBudget = withSpending.find(
    (budget) => budget.name === "Food & Dining",
  );
  assert.equal(foodBudget.spent, foodDining);
});
