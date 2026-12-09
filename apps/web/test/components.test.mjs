import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import {
  bills,
  budgets,
  currentMonth,
  fakeActivity,
  filingsBlockedResponse,
  filingsEmptyResponse,
  filingsResponse,
  historyBars,
  historyDates,
  macdValues,
  portfolioSummary,
  rsiValues,
  stubGoals,
  stubProfile,
  stubProfileData,
  stubUser,
  transactions,
  valuedHoldings,
} from "./fixtures.mjs";
await register("./tsx-loader.mjs", import.meta.url);

// The market shell and its watchlist rail use the shared toast system,
// which the root layout provides in the app — wrap those renders here.
const { ToastProvider } = await import("../lib/toast.tsx");

const dash = "../app/(module-one)/dashboard";
const { Icon, MiniStat, PanelHeading, ProgressBar } = await import(
  `${dash}/ui.tsx`
);
const SummaryCards = (await import(`${dash}/summary-cards.tsx`)).default;
const RecentTransactions = (await import(`${dash}/recent-transactions.tsx`))
  .default;
const { ActivityEmpty, ActivityError } = await import(
  `${dash}/recent-transactions.tsx`
);
const BalanceBreakdownCard = (
  await import(`${dash}/balance-breakdown-card.tsx`)
).default;
const ExpenseBreakdownCard = (
  await import(`${dash}/expense-breakdown-card.tsx`)
).default;
const SpendingAnalysis = (await import(`${dash}/spending-analysis.tsx`))
  .default;
const UpcomingBills = (await import(`${dash}/upcoming-bills.tsx`)).default;
const ReadinessCard = (await import(`${dash}/readiness-card.tsx`)).default;
const PlanningCards = (await import(`${dash}/planning-cards.tsx`)).default;
const BudgetEditor = (await import(`${dash}/budget-editor.tsx`)).default;
const { Modal } = await import(`${dash}/modal.tsx`);
const { Header } = await import(`${dash}/navigation.tsx`);
const { DashboardDialog, TransactionForm } = await import(
  `${dash}/dashboard-dialog.tsx`
);
const ExpenseEntry = (await import(`${dash}/expense-entry.tsx`)).default;
const AiChat = (await import(`${dash}/ai-chat.tsx`)).default;
const { ReasoningIndicator, VerificationNote, aiErrorMessage } = await import(
  `${dash}/ai-chat.tsx`
);
const { ActivityApiError } = await import(`${dash}/use-activity.ts`);
const Dashboard = (await import(`${dash}/dashboard.tsx`)).default;
const TrackerOverview = (await import(`${dash}/tracker-overview.tsx`)).default;
const FinancialProfileForm = (
  await import("../app/(module-one)/onboarding/financial-profile-form.tsx")
).default;
const BudgetFields = (
  await import("../app/(module-one)/onboarding/budget-fields.tsx")
).default;
const OnboardingForm = (
  await import("../app/(module-one)/onboarding/onboarding-form.tsx")
).default;
const AuthForm = (await import("../auth/auth-form.tsx")).default;
const LandingPage = (await import("../app/(module-one)/landing-page.tsx"))
  .default;
// Fix 7 — the landing header carries the global AI chat FAB, which
// reads its open state from the provider the root layout renders.
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");
const LandingMotion = (await import("../app/(module-one)/landing-motion.tsx"))
  .default;
const ProfileLoading = (await import("../auth/profile-loading.tsx")).default;
const ProfileError = (await import("../auth/profile-error.tsx")).default;
const { MarketShell } =
  await import("../app/(module-two)/market/market-shell.tsx");
const { PortfolioSection } =
  await import("../app/(module-two)/market/portfolio.tsx");
const { HoldingsSection, HoldingsDeck } =
  await import("../app/(module-two)/market/holdings.tsx");
const { OptimizerSection } =
  await import("../app/(module-two)/market/optimizer.tsx");
const { ScreenerSection } =
  await import("../app/(module-two)/market/screener.tsx");
const { MacdChart, PriceChart, RsiChart } =
  await import("../app/(module-two)/market/price-chart.tsx");
const { HoldingForm } =
  await import("../app/(module-two)/market/holding-form.tsx");
const { StockNewsSection } =
  await import("../app/(module-two)/market/stock/[symbol]/stock-news.tsx");
const { NewsEventsRail } =
  await import("../app/(module-two)/market/overview-panels.tsx");
const { FilingsContent, StockFilingsSection } =
  await import("../app/(module-two)/market/stock/[symbol]/stock-filings.tsx");
const StockProfile = (
  await import("../app/(module-two)/market/stock/[symbol]/stock-profile.tsx")
).default;
const Market = (await import("../app/(module-two)/market/market.tsx")).default;
const { Watchlist } = await import("../app/(module-two)/market/watchlist.tsx");

const noop = () => {};
const asyncNoop = async () => {};

function render(element) {
  // React inserts <!-- --> comment nodes around interpolated text in SSR
  // output; strip them so assertions read the text a user sees.
  return renderToString(element).replaceAll("<!-- -->", "");
}

// Phase 1: the money-move dialogs fire toasts (useToast), so every
// render that mounts them needs the provider — the root layout provides
// it in the app, and the tests wrap it here.
function renderWithToast(element) {
  return render(createElement(ToastProvider, null, element));
}

test("ui primitives render their content", () => {
  const icon = render(createElement(Icon, { name: "pie" }));
  assert.match(icon, /<svg/);
  const stat = render(
    createElement(MiniStat, { label: "After tax", value: "₹85,000" }),
  );
  assert.match(stat, /After tax/);
  assert.match(stat, /₹85,000/);
  const bar = render(createElement(ProgressBar, { value: 75, tone: "accent" }));
  assert.match(bar, /75%/);
  const heading = render(
    createElement(
      PanelHeading,
      { icon: "pie", title: "Test Panel" },
      "child content",
    ),
  );
  assert.match(heading, /Test Panel/);
  assert.match(heading, /child content/);
});

test("goal percentages floor the aria value so it agrees with the visible label", async () => {
  // One rounding convention (Phase 1, #6): the visible label floors
  // (16.67% shows "16%"), so aria-valuenow must floor too — never 17.
  const bar = render(
    createElement(ProgressBar, { value: 16.67, label: "Goal progress" }),
  );
  assert.match(bar, /aria-valuenow="16"/);
  const over = render(
    createElement(ProgressBar, { value: 123.4, label: "Goal progress" }),
  );
  assert.match(over, /aria-valuenow="100"/);
  const { default: GoalsView } = await import("../app/goals/goals-view.tsx");
  const goals = render(
    createElement(GoalsView, {
      profileData: {
        profile: stubProfile,
        goals: [
          {
            id: "goal-floor",
            name: "Floor check",
            target_amount: "60000",
            target_date: "2027-06-30",
            priority: "medium",
            saved_amount: "10000",
          },
        ],
        onboarding_completed: true,
      },
    }),
  );
  assert.match(goals, />16%</);
  // Phase 3: the goal card renders a liquid-fill gauge, not a
  // ProgressBar — the floored 16% agrees between the visible label
  // and the gauge's accessible name; it is never 17%.
  assert.match(goals, /Floor check savings progress: 16% funded/);
  assert.match(goals, /Floor check, 16% saved/);
  assert.doesNotMatch(goals, /17%/);
  // PlanningView has no visible percent label — its aria values follow
  // the same floor convention by construction; assert the source.
  const root = path.dirname(fileURLToPath(import.meta.url));
  const planning = readFileSync(
    path.join(root, "../app/planning/planning-view.tsx"),
    "utf8",
  );
  assert.ok(
    planning.includes("Math.floor((item.amount / surplus) * 100)"),
    "planning aria-valuenow must floor the share",
  );
  assert.ok(
    !planning.includes("Math.round((item.amount / surplus) * 100)"),
    "planning aria-valuenow must not round the share",
  );
});

function renderSummaryCards(overrides = {}) {
  return render(
    createElement(SummaryCards, {
      onReport: noop,
      profile: stubProfile,
      ...overrides,
    }),
  );
}

test("SummaryCards shows reported balances and payday without repeating monthly KPIs", () => {
  // Phase 6: the net worth reads the single current-value
  // definition — stub holdings at current value ₹50,000 (no gain),
  // so ₹1,50,000 saved + ₹50,000 holdings − ₹0 = ₹2,00,000.
  const html = renderSummaryCards({ holdingsValue: 50000 });
  assert.match(html, /Account snapshot/);
  // Rollback (30 Nov 2026): the restored pre-revamp card renders the
  // value directly in <dd>; the revamp had wrapped it in a <span>.
  assert.match(html, /Total savings · reported<\/dt><dd>₹1,50,000<\/dd>/);
  assert.match(html, /Net worth · current value/);
  assert.match(html, /₹2,00,000/);
  assert.match(html, /Day 1 of each month/);
  assert.match(html, /View report/);
  assert.doesNotMatch(html, /Monthly income|Monthly expenses|of plan/);
});

test("SummaryCards prices the net worth at current value, not cost", () => {
  // Same stub profile, holdings now worth ₹55,000 on ₹50,000 paid:
  // the +₹5,000 unrealised gain must show up in the net worth.
  const html = renderSummaryCards({ holdingsValue: 55000 });
  assert.match(html, /₹2,05,000/);
  const loading = renderSummaryCards({ holdingsLoading: true });
  assert.match(loading, /Loading…/);
  assert.doesNotMatch(loading, /Incomplete profile/);
});

test("SummaryCards distinguishes missing balances from zero and hides an unset payday", () => {
  const html = renderSummaryCards({
    profile: { ...stubProfile, current_savings: null, payday: null },
  });
  assert.match(html, /Not recorded/);
  assert.match(html, /Incomplete profile/);
  assert.doesNotMatch(html, /Payday|₹0\.00/);
});

test("RecentTransactions lists the newest first with edit and remove actions", () => {
  const html = render(
    createElement(RecentTransactions, {
      transactions,
      loading: false,
      error: "",
      onRetry: noop,
      onAdd: noop,
      onSeeAll: noop,
      onEdit: noop,
      onRemove: noop,
    }),
  );
  assert.match(html, /Recent transactions/);
  assert.match(html, /Swiggy dinner/);
  assert.match(html, /Monthly salary/);
  assert.match(html, /Edit Swiggy dinner/);
  assert.match(html, /Remove Swiggy dinner/);
  // Newest first: the metro recharge (yesterday) precedes the salary.
  assert.ok(html.indexOf("Metro recharge") < html.indexOf("Monthly salary"));
});

test("RecentTransactions shows the empty state and the error state", () => {
  const empty = render(
    createElement(RecentTransactions, {
      transactions: [],
      loading: false,
      error: "",
      onRetry: noop,
      onAdd: noop,
      onSeeAll: noop,
      onEdit: noop,
      onRemove: noop,
    }),
  );
  assert.match(empty, /Your activity starts here/);
  const failed = render(
    createElement(RecentTransactions, {
      transactions: [],
      loading: false,
      error: "Unable to reach your account.",
      onRetry: noop,
      onAdd: noop,
      onSeeAll: noop,
      onEdit: noop,
      onRemove: noop,
    }),
  );
  assert.match(failed, /Unable to reach your account\./);
  const errorOnly = render(
    createElement(ActivityError, {
      error: "Something broke.",
      onRetry: noop,
    }),
  );
  assert.match(errorOnly, /Something broke\./);
  const emptyOnly = render(
    createElement(ActivityEmpty, {
      title: "Your activity starts here",
      description: "Add your first transaction.",
      onAdd: noop,
      action: "Add transaction",
    }),
  );
  assert.match(emptyOnly, /Your activity starts here/);
});

test("BalanceBreakdownCard shows the month label and the cash flow", () => {
  const month = currentMonth();
  const html = render(
    createElement(BalanceBreakdownCard, {
      month,
      onMonth: noop,
      profile: stubProfile,
      transactions,
      loading: false,
      error: "",
      onRetry: noop,
    }),
  );
  assert.match(html, /Balance development/);
  assert.match(html, /Net flow in/);
  const label = new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
  assert.ok(html.includes(label), `expected the month label ${label}`);
  assert.match(html, /Previous month/);
  assert.match(html, /Next month/);
});

test("ExpenseBreakdownCard allocates the budget split across categories", () => {
  const html = render(
    createElement(ExpenseBreakdownCard, { profile: stubProfile }),
  );
  assert.match(html, /Planned expenses/);
  assert.match(html, /Rent/);
  assert.match(html, /Groceries/);
  // Rent is 30% of ₹85,000.
  assert.match(html, /₹25,500/);
});

test("ExpenseBreakdownCard falls back to fixed/variable totals without a split", () => {
  const html = render(
    createElement(ExpenseBreakdownCard, {
      profile: { ...stubProfile, budget_split: null },
    }),
  );
  assert.match(html, /Fixed expenses/);
  assert.match(html, /Variable expenses/);
});

test("SpendingAnalysis renders the breakdown for the current week", () => {
  const html = render(
    createElement(SpendingAnalysis, {
      transactions,
      bills: bills.map(({ id, name, amount, dueDate }) => ({
        id,
        name,
        amount,
        dueDate,
      })),
      loading: false,
      error: "",
      onRetry: noop,
    }),
  );
  assert.match(html, /Spending analysis/);
  assert.match(html, /Food &amp; Dining/);
});

test("UpcomingBills lists bills in due-date order with payment actions", () => {
  const html = render(
    createElement(UpcomingBills, {
      activity: fakeActivity(bills),
    }),
  );
  assert.match(html, /Upcoming bills/);
  assert.match(html, /Electricity/);
  assert.match(html, /Broadband/);
  // Phase 3: the pay action is a volt pill labelled with the amount.
  assert.match(html, /Pay Electricity, ₹2,400/);
  // Overdue first: Broadband (due 2 days ago) precedes Electricity.
  assert.ok(html.indexOf("Broadband") < html.indexOf("Electricity"));
});

test("UpcomingBills shows the empty state with no bills", () => {
  const html = render(
    createElement(UpcomingBills, { activity: fakeActivity([]) }),
  );
  assert.match(html, /A little less to remember/);
});

test("ReadinessCard renders its loading state before the fetch settles", () => {
  const html = render(createElement(ReadinessCard));
  assert.match(html, /Investment readiness/);
  assert.match(html, /Loading your readiness score…/);
});

test("PlanningCards shows budgets and goals with their progress", () => {
  const html = render(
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
  assert.match(html, /Budget status/);
  assert.match(html, /Emergency fund/);
  assert.match(html, /New laptop/);
  assert.match(html, /Rent/);
});

test("PlanningCards shows the loading state while budgets load", () => {
  const html = render(
    createElement(PlanningCards, {
      budgets: [],
      goals: [],
      onManage: noop,
      onAdd: noop,
      onGoalSavedAmount: noop,
      loading: true,
      error: "",
      onRetry: noop,
    }),
  );
  assert.match(html, /Loading budget spending…/);
});

test("BudgetEditor opens with the saved split totalling 100%", () => {
  const html = render(
    createElement(BudgetEditor, {
      data: stubProfileData,
      onSaved: noop,
      onClose: noop,
    }),
  );
  assert.match(html, /Manage budget percentages/);
  assert.match(html, /100% allocated/);
  assert.match(html, /Rent/);
  assert.match(html, /<dialog/);
});

test("Modal renders a labelled dialog with its children", () => {
  const html = render(
    createElement(
      Modal,
      { title: "Test dialog", onClose: noop },
      createElement("p", null, "Dialog body"),
    ),
  );
  assert.match(html, /<dialog/);
  assert.match(html, /Test dialog/);
  assert.match(html, /Dialog body/);
});

test("Header shows the activity tools for the dashboard", () => {
  const header = render(
    createElement(Header, {
      month: currentMonth(),
      onMonth: noop,
      query: "",
      onQuery: noop,
      onSearch: noop,
      onAdd: noop,
      onNotifications: noop,
      notificationCount: 2,
    }),
  );
  assert.match(header, /FinVerse/);
  assert.match(header, /Activity month/);
  assert.match(header, /Search transactions/);
  assert.match(header, /Notifications, 2 bills need attention/);
  assert.match(header, /Add transaction/);
});

// Phase 6: the Sidebar / WorkspaceRail / ProfileMenu exports were
// deleted — the Phase 1 pill nav replaced the sidebar and no page
// rendered them. The customisable navigation is covered by the pill
// nav tests (phase-1-shell.test.mjs) instead.

const dialogProps = {
  onClose: noop,
  transactions,
  transactionsLoading: false,
  transactionsError: "",
  onRetryTransactions: noop,
  notifications: [
    {
      source: "bill",
      billId: "b2",
      billName: "Broadband",
      kind: "overdue",
      dueDate: bills[1].dueDate,
      amountDue: 999,
      daysUntilDue: -2,
    },
  ],
  notificationsLoading: false,
  notificationsError: "",
  onRetryNotifications: noop,
  query: "",
  onQuery: noop,
  profile: stubProfile,
  onTransaction: asyncNoop,
  editingTransaction: null,
  onEditTransaction: noop,
  onRemoveTransaction: noop,
  onTransactionEdit: asyncNoop,
  onTransactionRemove: asyncNoop,
};

test("DashboardDialog renders every dialog kind with its title", () => {
  const titles = {
    transaction: "Add transaction",
    transactions: "Transactions",
    goal: "Add savings goal",
    report: "Account report",
    notifications: "Notifications",
  };
  for (const [kind, title] of Object.entries(titles)) {
    const html = renderWithToast(
      createElement(DashboardDialog, { ...dialogProps, kind }),
    );
    assert.ok(html.includes(title), `expected ${kind} to show ${title}`);
  }
  const editing = renderWithToast(
    createElement(DashboardDialog, {
      ...dialogProps,
      kind: "edit-transaction",
      editingTransaction: transactions[0],
    }),
  );
  assert.match(editing, /Edit transaction/);
  assert.match(editing, /Swiggy dinner/);
  const removing = renderWithToast(
    createElement(DashboardDialog, {
      ...dialogProps,
      kind: "remove-transaction",
      editingTransaction: transactions[0],
    }),
  );
  assert.match(removing, /Remove transaction/);
  assert.match(removing, /Swiggy dinner/);
});

test("DashboardDialog exposes the CSV, PDF and Excel exports", () => {
  const html = renderWithToast(
    createElement(DashboardDialog, { ...dialogProps, kind: "transactions" }),
  );
  assert.match(html, /Export CSV/);
  assert.match(html, /Export PDF/);
  assert.match(html, /Export Excel/);
  const report = renderWithToast(
    createElement(DashboardDialog, { ...dialogProps, kind: "report" }),
  );
  assert.match(report, /Account report/);
  assert.match(report, /Export PDF/);
});

test("DashboardDialog notifications list the overdue bill", () => {
  const html = renderWithToast(
    createElement(DashboardDialog, { ...dialogProps, kind: "notifications" }),
  );
  assert.match(html, /Notifications/);
  assert.match(html, /Broadband/);
});

test("DashboardDialog notifications list a fired price alert alongside bills", () => {
  const html = renderWithToast(
    createElement(DashboardDialog, {
      ...dialogProps,
      kind: "notifications",
      notifications: [
        ...dialogProps.notifications,
        {
          source: "price-alert",
          alertId: "watch-1",
          symbol: "RELIANCE.NS",
          name: "Reliance Industries Limited",
          alertDirection: "above",
          alertPrice: 2500,
          currency: "INR",
          firedAt: "2026-11-24T10:00:00.000Z",
        },
      ],
    }),
  );
  assert.match(html, /Broadband/);
  assert.match(html, /RELIANCE\.NS/);
  assert.match(html, /Price alert/);
  assert.match(html, /₹2,500\.00/);
});

test("DashboardDialog notifications show the empty state when nothing is due or fired", () => {
  const html = renderWithToast(
    createElement(DashboardDialog, {
      ...dialogProps,
      kind: "notifications",
      notifications: [],
    }),
  );
  assert.match(html, /All caught up/);
  assert.match(html, /no price alerts fired/);
});

const overviewQuote = (overrides = {}) => ({
  symbol: "RELIANCE.NS",
  name: "Reliance Industries Limited",
  price: 2600,
  previousClose: 2580,
  change: 20,
  changePercent: 0.78,
  currency: "INR",
  sector: "Energy",
  fetchedAt: "2026-11-24T14:00:00.000Z",
  stale: false,
  ...overrides,
});

const overviewItem = (overrides = {}) => ({
  id: "watch-1",
  symbol: "RELIANCE.NS",
  name: "Reliance Industries Limited",
  note: null,
  alertDirection: "above",
  alertPrice: 2500,
  alertFiredAt: null,
  quote: overviewQuote(),
  ...overrides,
});

const overviewResponse = (overrides = {}) => ({
  indices: [],
  watchlist: [overviewItem()],
  alerts: [],
  unavailable: [],
  ...overrides,
});

function renderWatchlist(overview) {
  return render(
    createElement(Watchlist, {
      overview,
      loading: false,
      error: "",
      onChanged: noop,
    }),
  );
}

test("Watchlist shows newly fired price alerts", () => {
  const html = renderWatchlist(
    overviewResponse({
      alerts: [
        {
          id: "watch-1",
          symbol: "RELIANCE.NS",
          name: "Reliance Industries Limited",
          alertDirection: "above",
          alertPrice: 2500,
          price: 2600,
          currency: "INR",
          firedAt: "2026-11-24T14:00:00.000Z",
        },
      ],
      watchlist: [overviewItem({ alertFiredAt: "2026-11-24T14:00:00.000Z" })],
    }),
  );
  assert.match(html, /Price alerts fired/);
  assert.match(html, /rose to/);
  assert.match(html, /₹2,600\.00/);
  assert.match(html, /Target reached/);
});

test("Watchlist keeps Target reached from a recorded firing on a stale quote", () => {
  const html = renderWatchlist(
    overviewResponse({
      watchlist: [
        overviewItem({
          alertFiredAt: "2026-11-24T10:00:00.000Z",
          quote: overviewQuote({ stale: true }),
        }),
      ],
    }),
  );
  assert.match(html, /Target reached/);
  assert.doesNotMatch(html, /Awaiting quote/);
  assert.doesNotMatch(html, /Price alerts fired/);
});

test("Watchlist shows Watching for an un-crossed alert", () => {
  const html = renderWatchlist(
    overviewResponse({
      watchlist: [overviewItem({ quote: overviewQuote({ price: 2400 }) })],
    }),
  );
  assert.match(html, /Watching/);
  assert.doesNotMatch(html, /Price alerts fired/);
});

test("TransactionForm renders every field and prefills the initial record", () => {
  const html = renderWithToast(
    createElement(TransactionForm, {
      initial: transactions[0],
      submitLabel: "Save transaction",
      onSubmit: asyncNoop,
      onClose: noop,
      onSavingChange: noop,
    }),
  );
  assert.match(html, /name="name"/);
  assert.match(html, /name="amount"/);
  assert.match(html, /name="category"/);
  assert.match(html, /name="date"/);
  assert.match(html, /name="type"/);
  assert.match(html, /value="Swiggy dinner"/);
  assert.match(html, /Save transaction/);
});

test("ExpenseEntry offers plain words, voice and receipt capture", () => {
  const html = render(
    createElement(ExpenseEntry, {
      onTransaction: asyncNoop,
      disabled: false,
    }),
  );
  assert.match(html, /Add an expense in plain words/);
  assert.match(html, /e\.g\. coffee 250, or lunch Rs 1,250 yesterday/);
  assert.match(
    html,
    /Photograph a receipt \(the photo never leaves your device\)/,
  );
});

test("AiChat renders the prompt box and its helper states", () => {
  const html = render(createElement(AiChat));
  assert.match(html, /Ask FinVerse AI/);
  assert.match(html, /Why did I overspend on food this month\?/);
  assert.match(html, /AI mode/);
  assert.equal(aiErrorMessage(new Error("boom")), "boom");
  assert.equal(
    aiErrorMessage(
      Object.assign(new Error("timed out"), { name: "TimeoutError" }),
    ),
    "FinVerse AI took too long to answer. Please try again.",
  );
  assert.equal(
    aiErrorMessage(new ActivityApiError("slow down", 429)),
    "You are asking too quickly. Please wait a moment and try again.",
  );
  const reasoning = render(createElement(ReasoningIndicator));
  assert.ok(reasoning.length > 0);
  const verified = render(
    createElement(VerificationNote, {
      verification: { status: "verified", checksPassed: 2 },
    }),
  );
  assert.match(verified, /Verified against your data \(2 checks passed\)/);
  const template = render(
    createElement(VerificationNote, {
      verification: { status: "template", checksPassed: 0 },
    }),
  );
  assert.match(template, /generated from your verified numbers instead/);
  const unverified = render(
    createElement(VerificationNote, {
      verification: { status: "unverified", checksPassed: 0 },
    }),
  );
  assert.equal(unverified, "");
});

test("Dashboard renders every section with the profile data", () => {
  const html = render(
    createElement(Dashboard, {
      profileData: stubProfileData,
    }),
  );
  for (const section of [
    "FinVerse",
    // Phase 3: the hero is now "Your money" with the net-worth figure.
    "Your money",
    "Expense breakdown",
    "Account snapshot",
    "Balance development",
    "Recent transactions",
    "Upcoming bills",
    "Add an expense in plain words",
    // Restructure (1 Dec 2026): §03 is the compact goals strip and
    // §04 is insights — the only sections left after §01/§02.
    "Goals at a glance",
    "View all goals",
    "Financial insights",
    // A2 restore (2 Dec 2026): the Budget status strip is back on the
    // dashboard — spent vs limit for every category.
    "Budget status",
  ]) {
    assert.ok(
      html.includes(section),
      `expected the dashboard to show ${section}`,
    );
  }
  for (const gone of [
    "Spending analysis",
    "Cash flow history",
    "Planned expenses",
    "Monthly income",
    "Investment readiness",
    "Ask FinVerse AI",
    "Portfolio",
  ]) {
    assert.ok(
      !html.includes(gone),
      `expected the dashboard not to show ${gone}`,
    );
  }
  assert.ok(html.indexOf("Recent transactions") < html.indexOf('id="goals"'));
  assert.ok(html.indexOf('id="goals"') < html.indexOf("Financial insights"));
  assert.ok(!html.includes('id="insights"'));
  // Phase 1: the pill nav replaces the sidebar — the dashboard renders
  // its sections straight into <main>, with the Overview landmark for
  // the section rail, and no sidebar navigation remains.
  assert.match(
    html,
    /<div id="overview" data-fv-section="Overview" data-theme="light"/,
  );
  assert.doesNotMatch(html, /Dashboard navigation/);
  assert.match(html, /<main id="dashboard-content"/);
});

test("the tracker shows recorded actuals and keeps past goal progress available", () => {
  const props = {
    month: "2026-11",
    currentMonth: "2026-11",
    onMonth: noop,
    profile: stubProfile,
    transactions: [
      {
        id: "income",
        date: "2026-11-01",
        name: "Salary",
        category: "Income",
        amount: 1000,
      },
      {
        id: "expense",
        date: "2026-11-04",
        name: "Groceries",
        category: "Groceries",
        amount: -250.25,
      },
    ],
    goals: [
      {
        ...stubGoals[0],
        name: "Holiday fund",
        saved_amount: "100.00",
        target_amount: "500.00",
      },
    ],
    loading: false,
    error: "",
    onRetry: noop,
  };
  const html = render(createElement(TrackerOverview, props));
  assert.match(html, /₹749\.75/);
  assert.match(html, /₹250\.25/);
  // Rollback (30 Nov 2026): the restored pre-revamp tracker formats
  // whole rupees to 2dp via its local money() — "₹89,000.00 below plan".
  assert.match(html, /₹89,000\.00 below plan/);
  assert.doesNotMatch(html, /Holiday fund|account ledger/);
  assert.doesNotMatch(html, /€5,330\.20/);

  const history = render(
    createElement(TrackerOverview, { ...props, currentMonth: "2026-12" }),
  );
  assert.match(history, /Saving progress in November 2026/);
  assert.match(history, /Holiday fund/);
});

test("the hero prices net worth and Invested at holdings current value (Phase 6)", () => {
  const props = {
    month: "2026-11",
    currentMonth: "2026-11",
    onMonth: noop,
    profile: stubProfile,
    transactions: [],
    goals: [],
    loading: false,
    error: "",
    onRetry: noop,
  };
  // Stub profile: ₹1,50,000 saved, ₹50,000 reported invested. With
  // the holdings now worth ₹55,000, the hero must show ₹2,05,000
  // (not the ₹2,00,000 cost-basis total) and the Invested pot
  // ₹55,000 — labelled as current value, never cost.
  const html = render(
    createElement(TrackerOverview, { ...props, holdingsValue: 55000 }),
  );
  assert.match(html, /Net worth/);
  assert.match(html, /₹2,05,000/);
  assert.match(html, /Invested/);
  assert.match(html, /₹55,000\.00/);
  assert.match(html, /holdings at their current value/);
  assert.doesNotMatch(html, /₹2,00,000/);
  // Fix 2: the derivation under the total spells out the same values
  // netWorth() uses — Savings ₹1,50,000 + Holdings ₹55,000 − Debt ₹0 —
  // and the pots carry notes saying why they never add up to it.
  assert.match(html, /Savings ₹1,50,000\.00/);
  assert.match(html, /Holdings ₹55,000\.00/);
  assert.match(html, /Debt ₹0\.00/);
  assert.match(html, /different views of the same money/);
  assert.match(html, /held within savings/);
  // While the portfolio summary loads, the figure is unknown —
  // shown as "…", never a cost-basis stand-in.
  const loading = render(
    createElement(TrackerOverview, { ...props, holdingsLoading: true }),
  );
  assert.match(loading, /…/);
  assert.match(loading, /Holdings …/);
  assert.doesNotMatch(loading, /₹2,00,000/);
});

test("the tracker distinguishes an empty month from an unavailable ledger", () => {
  const props = {
    month: "2026-11",
    currentMonth: "2026-11",
    onMonth: noop,
    profile: stubProfile,
    transactions: [],
    goals: [],
    loading: false,
    onRetry: noop,
  };
  const empty = render(createElement(TrackerOverview, { ...props, error: "" }));
  // Empty month: the Top spending panel replaces the old balance-trend
  // sparkline, so its empty state (not the sparkline's "No
  // transactions recorded this month.") is what an empty month shows.
  assert.match(empty, /Top spending/);
  assert.match(empty, /No expenses recorded for this month/);
  assert.match(empty, /Account snapshot/);
  assert.doesNotMatch(empty, /Recorded balance trend/);
  assert.doesNotMatch(empty, /Recorded daily closing balance/);
  assert.doesNotMatch(
    empty,
    /Recorded spending and budget by category|Individual expenses by category/,
  );

  const incomeOnly = render(
    createElement(TrackerOverview, {
      ...props,
      error: "",
      transactions: [
        {
          id: "a",
          name: "Salary",
          category: "Salary",
          amount: 500,
          date: "2026-11-01",
        },
      ],
    }),
  );
  assert.match(incomeOnly, /Income entries/);
  assert.doesNotMatch(
    incomeOnly,
    /Recorded spending and budget by category|Individual expenses by category/,
  );

  const failed = render(
    createElement(TrackerOverview, {
      ...props,
      error: "Account service unavailable",
    }),
  );
  assert.match(failed, /Account service unavailable/);
  assert.match(failed, /Try again/);
  // Unavailable ledger: neither the Top spending nor the breakdown
  // empty state may show — the error state replaces them.
  assert.doesNotMatch(failed, /No expenses recorded for this month/);
});

test("expense chart labels and bars share the same exact recorded and budget scale", () => {
  const html = render(
    createElement(TrackerOverview, {
      month: "2026-11",
      currentMonth: "2026-11",
      onMonth: noop,
      profile: {
        ...stubProfile,
        monthly_income: "1.00",
        budget_split: { food: 50, shopping: 50 },
      },
      transactions: [
        {
          id: "food",
          date: "2026-11-04",
          name: "Food",
          category: "Food & Dining",
          amount: -0.25,
        },
      ],
      goals: [],
      loading: false,
      error: "",
      onRetry: noop,
    }),
  );
  assert.match(html, /Recorded: ₹0.25/);
  assert.equal([...html.matchAll(/Budget: ₹0.50/g)].length, 2);
  assert.equal([...html.matchAll(/style="height:100%"/g)].length, 2);
  assert.equal([...html.matchAll(/style="height:50%"/g)].length, 1);
  assert.doesNotMatch(html, /style="height:0%"/);
  assert.equal([...html.matchAll(/data-endpoint="true"/g)].length, 1);
});

test("FinancialProfileForm starts on Income with the saved values", () => {
  const html = render(
    createElement(FinancialProfileForm, {
      initialData: stubProfileData,
      onSaved: noop,
      onCancel: noop,
      onSavingChange: noop,
    }),
  );
  assert.match(html, />Income</);
  assert.match(html, /85000/);
  assert.match(html, /1\. Income/);
  assert.match(html, /4\. Investing profile/);
});

test("FinancialProfileForm opens on a later step when asked", () => {
  const html = render(
    createElement(FinancialProfileForm, {
      initialData: stubProfileData,
      initialStep: 2,
      onSaved: noop,
      onCancel: noop,
      onSavingChange: noop,
    }),
  );
  assert.match(html, />Savings and goals</);
});

test("BudgetFields reports the allocation total and the remaining share", () => {
  const full = render(
    createElement(BudgetFields, {
      income: "85000",
      split: stubProfile.budget_split,
      onChange: noop,
    }),
  );
  assert.match(full, /100% allocated/);
  const partial = render(
    createElement(BudgetFields, {
      income: "85000",
      split: { rent: 30, groceries: 15 },
      onChange: noop,
    }),
  );
  assert.match(partial, /45% allocated/);
  assert.match(partial, /55% remaining/);
});

test("OnboardingForm is a 3-step deck starting with Your money", () => {
  const html = render(
    createElement(OnboardingForm, { initialName: "Test User" }),
  );
  assert.match(html, /Your money/);
  assert.match(html, /Your month/);
  assert.match(html, /Your first goal/);
  assert.match(html, /Step 1 of 3/);
  assert.match(html, /value="Test User"/);
  assert.match(html, /Skip this step/);
  assert.match(html, /Continue/);
  assert.match(html, /\/planning/);
});

test("AuthForm renders the login and sign-up copy with the Google button", () => {
  const preview = {
    netWorth: 289194.5,
    cash: 150000,
    invested: 139194.5,
    holdingsCount: 4,
  };
  const login = render(
    createElement(AuthForm, {
      mode: "login",
      googleAuthEnabled: true,
      preview,
    }),
  );
  assert.match(login, /Welcome back/);
  assert.match(login, /Welcome back/);
  assert.match(login, /Continue with Google/);
  assert.match(login, /\/auth\/sign-up/);
  // L2: the preview net worth is the shared current-value
  // derivation (cash + holdings at current value − debt), never a
  // hardcoded figure — and never the old rounded ₹2,89,195.
  assert.match(login, /₹2,89,194\.50/);
  assert.doesNotMatch(login, /₹2,89,195/);
  // Immersive split design: sample stats overlay on the photo panel.
  assert.match(login, /Net worth tracked/);
  assert.match(login, /4 holdings/);
  assert.match(login, /Investment readiness/);
  assert.match(login, /84\/100/);
  assert.match(login, /login-hero\.jpg/);
  const signup = render(
    createElement(AuthForm, {
      mode: "sign-up",
      googleAuthEnabled: true,
      preview,
    }),
  );
  assert.match(signup, /Create your account/);
  assert.match(signup, /\/auth\/login/);
  assert.match(signup, /₹2,89,194\.50/);
  const disabled = render(
    createElement(AuthForm, {
      mode: "login",
      googleAuthEnabled: false,
      preview,
    }),
  );
  assert.match(disabled, /disabled/);
});

test("LandingPage is the Forest & Volt rebuild: morph hero, tour, proof", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  assert.match(html, /FINVERSE \/ PERSONAL FINANCE \+ STOCKS/);
  // Fix 10 — the headline rises word by word out of masks, so the
  // words are in separate spans: match the tag-stripped text.
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /Every rupee/);
  assert.match(text, /has a job/);
  assert.match(text, /in one place\./);
  assert.match(html, /Budget in rupees, research Indian stocks/);
  assert.match(html, /Sample data/);
  assert.match(html, /Monthly cash flow/);
  assert.match(html, /FinVerse AI/);
  assert.match(html, /One product, six jobs\./);
  assert.match(html, /Add transaction/);
  assert.match(html, /Your money, measured/);
  assert.match(html, /Open your dashboard/);
  assert.match(html, /Data: Yahoo Finance · NSE · BSE · SEBI, 15-min delayed/);
  assert.match(html, /href="\/dashboard"/);
  assert.match(html, /href="\/market"/);
});

test("LandingMotion renders nothing without JavaScript", () => {
  assert.equal(render(createElement(LandingMotion)), "");
});

test("ProfileLoading and ProfileError render their states", () => {
  assert.match(
    render(createElement(ProfileLoading)),
    /Loading your financial profile\.\.\./,
  );
  const error = render(createElement(ProfileError, { retry: noop }));
  assert.match(error, /Unable to load your financial profile/);
  assert.match(error, /Try again/);
});

test("ProfileError renders the service-unavailable state for a backend outage", () => {
  // B57: a 503 from getServerProfile reaches this boundary as an error
  // whose message says the account service is unavailable.
  const error = render(
    createElement(ProfileError, {
      retry: noop,
      error: new Error("The account service is unavailable. Please try again."),
    }),
  );
  assert.match(error, /The account service is unavailable/);
  assert.match(error, /Your data is safe/);
  assert.match(error, /Try again/);
});

test("MarketShell frames a market page with its heading and children", () => {
  const html = render(
    createElement(
      ToastProvider,
      null,
      createElement(
        MarketShell,
        {
          initialTheme: "light",
          eyebrow: "Markets",
          title: "Market",
          description: "Prices from Yahoo Finance.",
        },
        createElement("p", null, "Page body"),
      ),
    ),
  );
  assert.match(html, /Markets/);
  assert.match(html, /Prices from Yahoo Finance\./);
  assert.match(html, /Page body/);
  assert.match(html, /data-theme="light"/);
  // Phase 1: the pill nav replaces the sidebar — the shell keeps the
  // heading, the children and the watchlist rail, and owns no
  // navigation of its own any more.
  assert.doesNotMatch(html, /Investment tools/);
  assert.match(html, /aria-label="Watchlist"/);
  assert.equal([...html.matchAll(/<nav\b/g)].length, 0);
  assert.match(html, /<main id="market-content"/);
});

test("PortfolioSection values the holdings and shows the return metrics", () => {
  const html = render(
    createElement(PortfolioSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onRetry: noop,
    }),
  );
  assert.match(html, /₹48,000/);
  assert.match(html, /\+9\.09%/);
  const loading = render(
    createElement(PortfolioSection, {
      summary: null,
      loading: true,
      error: "",
      onRetry: noop,
    }),
  );
  assert.match(loading, /Loading portfolio…/);
  const empty = render(
    createElement(PortfolioSection, {
      summary: { ...portfolioSummary, holdings: [] },
      loading: false,
      error: "",
      onRetry: noop,
    }),
  );
  assert.match(empty, /No holdings yet/);
  assert.match(empty, /₹0/);
  assert.match(empty, /Add your first holding/);
});

test("PortfolioSection adds cash as an allocation row so holdings + cash = 100%", () => {
  const html = render(
    createElement(PortfolioSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onRetry: noop,
      cash: 12000,
    }),
  );
  // 29,000 + 19,000 + 12,000 = 60,000: RELIANCE 48.33%, TCS 31.67%,
  // Cash 20.00% — the three rows sum to 100%.
  assert.match(html, /Cash &amp; savings from your profile/);
  assert.match(html, /48\.33%/);
  assert.match(html, /31\.67%/);
  assert.match(html, /20\.00%/);
  // No priced holdings: the allocation is 100% cash.
  const cashOnly = render(
    createElement(PortfolioSection, {
      summary: { ...portfolioSummary, holdings: [] },
      loading: false,
      error: "",
      onRetry: noop,
      cash: 12000,
    }),
  );
  assert.match(cashOnly, /Cash &amp; savings from your profile/);
  assert.match(cashOnly, /100\.00%/);
  // Mixed currencies: INR cash is not a share of a mixed sum, so the
  // cash row stays out and the mixed-currency warning stands.
  const mixed = render(
    createElement(PortfolioSection, {
      summary: {
        ...portfolioSummary,
        holdings: [
          ...valuedHoldings,
          {
            ...valuedHoldings[0],
            id: "h3",
            symbol: "AAPL",
            currency: "USD",
            currentValue: 100,
            investedValue: 90,
            gainLoss: 10,
            gainLossPercent: 11.11,
          },
        ],
        totals: {
          totalValue: 48100,
          totalInvested: 44090,
          totalGainLoss: 4010,
          totalGainLossPercent: 9.09,
        },
      },
      loading: false,
      error: "",
      onRetry: noop,
      cash: 12000,
    }),
  );
  assert.ok(!mixed.includes("Cash &amp; savings from your profile"));
  assert.match(mixed, /mix currencies/);
});

test("HoldingsSection lists each holding with its gain or loss", () => {
  const html = render(
    createElement(HoldingsSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onChanged: noop,
    }),
  );
  assert.match(html, /RELIANCE/);
  assert.match(html, /TCS/);
  assert.match(html, /\+20\.83%/);
  assert.match(html, /-5\.00%/);
  const loading = render(
    createElement(HoldingsSection, {
      summary: null,
      loading: true,
      error: "",
      onChanged: noop,
    }),
  );
  assert.match(loading, /Loading holdings…/);
  const empty = render(
    createElement(HoldingsSection, {
      summary: { ...portfolioSummary, holdings: [] },
      loading: false,
      error: "",
      onChanged: noop,
    }),
  );
  assert.match(empty, /No holdings yet/);
});

test("OptimizerSection asks for two priced holdings and fetches history for them", () => {
  const needsTwo = render(
    createElement(OptimizerSection, { holdings: [valuedHoldings[0]] }),
  );
  assert.match(
    needsTwo,
    /Add at least two holdings with live prices to compare allocations\./,
  );
  const fetching = render(
    createElement(OptimizerSection, { holdings: valuedHoldings }),
  );
  assert.match(fetching, /Optimizer/);
  assert.match(fetching, /Fetching a year of prices for your holdings…/);
  const loading = render(
    createElement(OptimizerSection, { holdings: [], loading: true }),
  );
  assert.match(loading, /Loading your holdings…/);
  assert.doesNotMatch(loading, /Add at least two holdings/);
  const failed = render(
    createElement(OptimizerSection, {
      holdings: [],
      loading: false,
      error: "Portfolio summary failed.",
      onRetry: noop,
    }),
  );
  assert.match(failed, /Portfolio summary failed\./);
  assert.match(failed, /Try again/);
  assert.doesNotMatch(failed, /Add at least two holdings/);
});

test("OptimizerSection previews locked steps 2–4 until step 1 is answered", () => {
  // With step 1 unanswered, the questions render while history loads and
  // steps 2–4 show designed previews (not bare disabled buttons).
  const html = render(
    createElement(OptimizerSection, { holdings: valuedHoldings }),
  );
  assert.match(html, /A Markowitz mean-variance optimisation/);
  assert.match(html, /Step 1 — three questions about risk/);
  assert.match(html, /If your portfolio fell 20% in a month/);
  assert.match(html, /Fetching a year of prices for your holdings…/);
  // One preview panel per locked step, each naming the lock.
  assert.equal([...html.matchAll(/aria-disabled="true"/g)].length, 3);
  assert.match(html, /Step 2 — the efficient frontier/);
  assert.match(
    html,
    /The efficient frontier — pick your risk point on the curve/,
  );
  assert.match(html, /Step 3 — the suggested mix/);
  assert.match(html, /The suggested mix — your allocation across the universe/);
  assert.match(html, /Step 4 — current vs suggested/);
  assert.match(
    html,
    /compare return, volatility, drawdown and sector mix side by side, then save the suggestion as a note/,
  );
  assert.match(html, /Saving never buys or sells anything/);
  // Every preview carries the unlock note and a link back to step 1.
  assert.equal([...html.matchAll(/Complete step 1 to unlock/g)].length, 6);
  assert.match(html, /href="#optimizer-step-1"/);
  assert.match(html, /Go to step 1/);
  // The locked step buttons stay disabled while step 1 is unanswered.
  assert.match(html, /disabled/);
});

test("OptimizerSection unlocks steps 2–4 once step 1 is answered", () => {
  // Seeded answers stand in for answering the three questions: the live
  // flow starts unanswered, and the unlock is the same answeredAll gate.
  const html = render(
    createElement(OptimizerSection, {
      holdings: valuedHoldings,
      initialAnswers: { drop: "hold", horizon: "over-5y", goal: "balanced" },
    }),
  );
  assert.match(html, /Your profile: <strong>Balanced<\/strong>/);
  assert.doesNotMatch(html, /Complete step 1 to unlock/);
  assert.doesNotMatch(
    html,
    /The efficient frontier — pick your risk point on the curve/,
  );
  assert.doesNotMatch(
    html,
    /The suggested mix — your allocation across the universe/,
  );
  assert.doesNotMatch(html, /aria-disabled="true"/);
  // No button is disabled any more: nav steps 2–4 and Continue are live.
  assert.doesNotMatch(html, /disabled/);
  assert.match(html, /Continue to the frontier →/);
});

test("ScreenerSection renders the filter mode with its screen button", () => {
  const html = render(createElement(ScreenerSection));
  assert.match(html, /Smart stock screener/);
  assert.match(html, /Loading the stock universe…/);
  assert.match(html, /Presets/);
  assert.match(html, /Sectors/);
  assert.match(html, /Name this screen/);
});

test("PriceChart, RsiChart and MacdChart render SVGs from history", () => {
  const price = render(
    createElement(PriceChart, { bars: historyBars, currency: "INR" }),
  );
  assert.match(price, /<svg/);
  assert.match(price, /<path/);
  const rsi = render(
    createElement(RsiChart, { values: rsiValues, dates: historyDates }),
  );
  assert.match(rsi, /<svg/);
  const short = render(
    createElement(RsiChart, {
      values: [null, 50],
      dates: ["2026-11-22", "2026-11-23"],
    }),
  );
  assert.match(short, /RSI needs at least 15 trading days of history\./);
  const macd = render(
    createElement(MacdChart, { values: macdValues, dates: historyDates }),
  );
  assert.match(macd, /<svg/);
});

test("HoldingForm renders its fields and can lock the symbol", () => {
  const html = render(
    createElement(HoldingForm, {
      title: "Add holding",
      submitLabel: "Add holding",
      initial: { symbol: "RELIANCE" },
      onSubmit: asyncNoop,
      onClose: noop,
    }),
  );
  assert.match(html, /Add holding/);
  assert.match(html, /value="RELIANCE"/);
  const locked = render(
    createElement(HoldingForm, {
      title: "Edit holding",
      submitLabel: "Save holding",
      initial: {
        symbol: "RELIANCE",
        quantity: 10,
        buyPrice: 2400,
        buyDate: "2025-01-15",
      },
      lockSymbol: true,
      onSubmit: asyncNoop,
      onClose: noop,
    }),
  );
  assert.match(locked, /readOnly/);
});

test("StockNewsSection renders its loading state for the symbol", () => {
  const html = render(createElement(StockNewsSection, { symbol: "RELIANCE" }));
  assert.match(html, /News &amp; sentiment/);
  assert.match(html, /Loading news…/);
});

test("StockNewsSection shows the guest note only when the parent says guest", () => {
  // The guest cookie is httpOnly, so the old document.cookie check was
  // blind and the note never showed; isGuest is now a prop from
  // StockProfile, which knows the signed-in state.
  const guest = render(
    createElement(StockNewsSection, { symbol: "RELIANCE", isGuest: true }),
  );
  assert.match(guest, /guest demo/);
  assert.match(guest, /Sign in to ask FinVerse AI/);
  const signedIn = render(
    createElement(StockNewsSection, { symbol: "RELIANCE" }),
  );
  assert.doesNotMatch(signedIn, /guest demo/);
  const root = path.dirname(fileURLToPath(import.meta.url));
  const stockNews = readFileSync(
    path.join(root, "../app/(module-two)/market/stock/[symbol]/stock-news.tsx"),
    "utf8",
  );
  assert.doesNotMatch(
    stockNews,
    /document\.cookie/,
    "guest detection must not read the httpOnly cookie from the client",
  );
});

test("NewsEventsRail asks the dock about a headline instead of linking to /market?q=", () => {
  // The old link went to `/market?q=…`, whose only consumer was the
  // unmounted AskFinverseDock — the question was silently dropped.
  // The rail now dispatches the same finverse:ask-context event the
  // news hub uses, with a "Sent to Ask FinVerse" note on click.
  const html = render(
    createElement(NewsEventsRail, {
      articles: [
        {
          title: "Reliance net profit rises 5%",
          publisher: "Yahoo Finance",
          publishedAt: "2026-12-04T10:00:00.000Z",
          url: "https://example.com/reliance-news",
          sentiment: {
            score: 1,
            label: "positive",
            matchedPositive: ["rises"],
            matchedNegative: [],
          },
          symbol: "RELIANCE.NS",
        },
      ],
      events: [],
      holidays: [],
      loading: false,
      error: "",
    }),
  );
  assert.match(html, /Reliance net profit rises 5%/);
  assert.match(html, /Ask about this news/);
  assert.doesNotMatch(html, /\/market\?q=/);
  assert.doesNotMatch(html, /Sent to Ask FinVerse/);
  const root = path.dirname(fileURLToPath(import.meta.url));
  const panels = readFileSync(
    path.join(root, "../app/(module-two)/market/overview-panels.tsx"),
    "utf8",
  );
  assert.match(
    panels,
    /finverse:ask-context/,
    "the rail asks via the dock event, like the news hub",
  );
});

test("market audit: optimizer step 4 explains a missing suggestion instead of rendering blank", () => {
  // `chosen` is null when no holding beats the risk-free rate (or the
  // minimum-variance solve fails). Step 3 says so, but step 4 is
  // reachable from the step nav even when its "Compare and save"
  // button is disabled — it used to render nothing at all.
  const root = path.dirname(fileURLToPath(import.meta.url));
  const optimizer = readFileSync(
    path.join(root, "../app/(module-two)/market/optimizer.tsx"),
    "utf8",
  );
  assert.match(
    optimizer,
    /step === 4 && chosen === null/,
    "step 4 must have a branch for a null suggestion",
  );
  assert.match(
    optimizer,
    /There is no suggested mix to compare against/,
    "the null-suggestion branch must say why there is no comparison",
  );
});

test("market audit: stock page never promises a merged total for a duplicate holding", () => {
  // POST /api/holdings rejects a duplicate symbol with 409, but the
  // review used to promise "After adding: N+M shares in total".
  const root = path.dirname(fileURLToPath(import.meta.url));
  const profile = readFileSync(
    path.join(
      root,
      "../app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
    ),
    "utf8",
  );
  assert.doesNotMatch(
    profile,
    /shares in total/,
    "no review fact may promise a merged total the backend rejects",
  );
  assert.match(
    profile,
    /Already tracked/,
    "the review must say the symbol is already tracked",
  );
  assert.match(
    profile,
    /View holding/,
    "the header must point at the existing holding instead of re-adding it",
  );
  assert.match(
    profile,
    /\/market\/portfolio#holdings/,
    "the existing holding link goes to the holdings section",
  );
});

test("market audit: triggered alerts name the target, not a price the quote reached", () => {
  // The triggered list shows the alert target; "rose to ₹X" read as
  // the price it fired at, which it need not have been.
  const root = path.dirname(fileURLToPath(import.meta.url));
  const alerts = readFileSync(
    path.join(root, "../app/(module-two)/market/alerts-manager.tsx"),
    "utf8",
  );
  assert.match(alerts, /rose above target/);
  assert.match(alerts, /fell below target/);
  assert.doesNotMatch(alerts, /"rose to"/);
  assert.doesNotMatch(alerts, /"fell to"/);
});

test("StockFilingsSection renders its loading state for the symbol", () => {
  const html = render(
    createElement(StockFilingsSection, { symbol: "HDFCBANK" }),
  );
  assert.match(html, /Filings &amp; Reports/);
  assert.match(html, /Loading filings…/);
});

test("FilingsContent renders announcement entries with source and date", () => {
  const html = render(createElement(FilingsContent, { data: filingsResponse }));
  assert.match(html, /Board meeting intimation\./);
  assert.match(html, /Results declared\./);
  assert.match(html, /NSE/);
  assert.match(html, /BSE/);
  assert.match(html, /24 Nov 2026/);
  assert.match(html, /https:\/\/www\.nseindia\.com\/board\.pdf/);
  assert.match(html, /Annual Reports/);
  assert.match(html, /Quarterly Results/);
  assert.match(html, /Investor Presentations/);
  assert.match(html, /DRHP/);
  assert.match(html, /Ratings/);
  assert.match(html, /Documents: NSE, BSE, SEBI/);
});

test("FilingsContent shows the honest blocked-feed state with official links", () => {
  const html = render(
    createElement(FilingsContent, { data: filingsBlockedResponse }),
  );
  assert.match(html, /exchange feed is unavailable right now/);
  assert.match(html, /NSE announcements for HDFCBANK/);
  assert.doesNotMatch(html, /Board meeting intimation\./);
});

test("FilingsContent shows the live empty state when there are no announcements", () => {
  const html = render(
    createElement(FilingsContent, { data: filingsEmptyResponse }),
  );
  assert.match(html, /No announcements in the last 30 days\./);
  assert.match(html, /Official links/);
});

test("StockProfile renders the loading states for a symbol", () => {
  const html = render(
    createElement(
      ToastProvider,
      null,
      createElement(StockProfile, { symbol: "RELIANCE", user: stubUser }),
    ),
  );
  assert.match(html, /Loading RELIANCE…/);
  assert.match(html, /Loading price history…/);
  assert.match(html, /Loading fundamentals…/);
  assert.match(html, /Loading peers…/);
  // Research is tabbed (?tab=news / ?tab=filings): the filings and news
  // panels mount only on their tab, so their loading states are not on
  // the default overview render — but the tabs themselves are.
  assert.match(html, /Filings &amp; events/);
});

test("Market renders the indices, search, watchlist and portfolio sections", () => {
  const html = render(
    createElement(
      ToastProvider,
      null,
      createElement(Market, { user: stubUser }),
    ),
  );
  assert.match(html, /Benchmarks/);
  assert.match(html, /Loading stock prices and technical indicators…/);
  assert.match(html, /The market at a glance/);
});

test("Phase 3: constellation shows the same allocation as the donut, grouped by sector", () => {
  const html = render(
    createElement(PortfolioSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onRetry: noop,
      cash: null,
    }),
  );
  // The donut stays: RELIANCE 60.42% of the ₹48,000 priced total.
  assert.match(html, /60\.42%/);
  // The constellation groups the same holdings by sector, node size =
  // share: RELIANCE 60.4%, TCS 39.6% of the same ₹48,000.
  assert.match(html, /Diversification at a glance/);
  assert.match(html, /Reliance Industries: 60\.4% · ₹29,000/);
  assert.match(html, /Tata Consultancy Services: 39\.6% · ₹19,000/);
  assert.match(html, /Energy/);
  assert.match(html, /Technology/);
  // Default selection is the largest holding, with its share + value.
  assert.match(html, /Reliance Industries<\/strong> · 60\.4% · ₹29,000/);
  // No priced holdings: the donut's copy stands and the constellation
  // renders nothing instead of a second empty state.
  const unpriced = render(
    createElement(PortfolioSection, {
      summary: {
        ...portfolioSummary,
        holdings: valuedHoldings.map((h) => ({
          ...h,
          priced: false,
          currentPrice: null,
          currentValue: null,
          gainLoss: null,
          gainLossPercent: null,
        })),
      },
      loading: false,
      error: "",
      onRetry: noop,
      cash: null,
    }),
  );
  assert.match(unpriced, /Allocation needs a priced holding\./);
  assert.doesNotMatch(unpriced, /Diversification at a glance/);
});

test("Phase 3: holdings Grid renders the same totals as the table", () => {
  const table = render(
    createElement(HoldingsSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onChanged: noop,
    }),
  );
  assert.match(table, /Priced total/);
  assert.match(table, /₹48,000/);
  assert.match(table, /₹4,000/);
  const grid = render(
    createElement(HoldingsSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onChanged: noop,
      initialView: "grid",
    }),
  );
  // Same holdings, same values, same totals line as the table footer.
  assert.match(grid, /Reliance Industries/);
  assert.match(grid, /Tata Consultancy Services/);
  assert.match(grid, /₹29,000/);
  assert.match(grid, /₹19,000/);
  assert.match(grid, /Priced total ₹48,000 · Gain\/loss ₹4,000/);
  // Tag pills derive from the holding record: sector tags only — the
  // fixtures report no dividend yield, so no #Dividend is guessed.
  assert.match(grid, /#Energy/);
  assert.match(grid, /#Technology/);
  assert.doesNotMatch(grid, /#Dividend/);
  const dividend = render(
    createElement(HoldingsSection, {
      summary: {
        ...portfolioSummary,
        holdings: valuedHoldings.map((h) =>
          h.id === "h1" ? { ...h, dividendYield: 0.02 } : h,
        ),
      },
      loading: false,
      error: "",
      onChanged: noop,
      initialView: "grid",
    }),
  );
  assert.match(dividend, /#Dividend/);
});

test("Phase 3: holdings Showcase features the largest holding with its totals", () => {
  const html = render(
    createElement(HoldingsSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onChanged: noop,
      initialView: "showcase",
    }),
  );
  assert.match(html, /Featured holding · largest by current value/);
  assert.match(html, /Reliance Industries/);
  assert.match(html, /₹2,900/);
  assert.match(html, /60\.4% of priced holdings/);
  assert.match(html, /Priced total ₹48,000 · Gain\/loss ₹4,000/);
  // The chart fetches in an effect, so SSR shows the loading state.
  assert.match(html, /Loading chart…/);
});

test("Phase 3: holdings Deck steps through holdings and flips to honest fundamentals", () => {
  const html = render(
    createElement(HoldingsSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onChanged: noop,
      initialView: "deck",
    }),
  );
  assert.match(html, /Holding 1 of 2/);
  assert.match(html, /Reliance Industries/);
  assert.match(html, /₹2,900/);
  assert.match(html, /Show fundamentals/);
  assert.match(html, /aria-label="Next holding"/);
  assert.match(html, /Priced total ₹48,000 · Gain\/loss ₹4,000/);
  // Flipped back: fundamentals from the holding record, and P/E +
  // 52-week range honestly deferred to the stock page, never guessed.
  const back = render(
    createElement(HoldingsDeck, {
      holdings: valuedHoldings,
      summary: portfolioSummary,
      onDetails: noop,
      initialFlipped: true,
    }),
  );
  assert.match(back, /Average cost/);
  assert.match(back, /₹2,400/);
  assert.match(back, /Dividend yield/);
  assert.match(back, /Not reported/);
  assert.match(
    back,
    /P\/E and the 52-week range aren&#x27;t stored on a holding/,
  );
  assert.match(back, /see them on the stock page/);
});
