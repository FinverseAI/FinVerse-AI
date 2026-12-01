"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { ProfileResponse } from "../../../lib/profile";
import { cents, netWorth, profileTotals } from "../../../lib/profile";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";

import { onboardingBudgets } from "../../../lib/onboarding";
import { type Transaction } from "./data";
import { Header, useWorkspaceTheme } from "./navigation";
import BalanceBreakdownCard from "./balance-breakdown-card";
import ExpenseBreakdownCard from "./expense-breakdown-card";
import PlanningCards from "./planning-cards";
import RecentTransactions from "./recent-transactions";
import UpcomingBills, { type Bill } from "./upcoming-bills";
import SpendingAnalysis from "./spending-analysis";
import ReadinessCard from "./readiness-card";
import AiChat, { type AiChatHandle } from "./ai-chat";
import FinanceInsights from "./finance-insights";
import ExpenseEntry from "./expense-entry";
import { useActivity, activityRequest } from "./use-activity";
import {
  notifyChanged,
  useSyncedRefresh,
  type SyncKey,
} from "../../../lib/activity-sync";
import { budgetsWithSpending, dateKey } from "./spending-data";
import {
  billNotifications,
  budgetNotifications,
  priceAlertNotifications,
  type DashboardNotification,
} from "../../../lib/notifications";
import type { FiredAlert } from "../../../lib/market";
import { todayIst } from "../../../lib/market";
import { dashboardAskContext, suggestedQuestions } from "../../../lib/ai";
import { FvDialog } from "../../../components/fv-dialog";
import type { DialogKind } from "./dashboard-dialog";
import TrackerOverview from "./tracker-overview";
import {
  BudgetGaugeWidget,
  NetFlowWidget,
  UpiReceiptWidget,
} from "./widgets-strip";
import { FvSectionHeader } from "../../../components/fv-money";
import { PortfolioSection } from "../../(module-two)/market/portfolio";
import { useMarketData } from "../../(module-two)/market/market-data";
import type { PortfolioSummary } from "../../../lib/market";
import styles from "./dashboard.module.css";

const FinancialProfileForm = dynamic(
  () => import("../onboarding/financial-profile-form"),
  {
    loading: () => <p role="status">Loading financial profile...</p>,
  },
);
const BudgetEditor = dynamic(() => import("./budget-editor"));
const DashboardDialog = dynamic(() =>
  import("./dashboard-dialog").then((module) => module.DashboardDialog),
);

/** Keys this screen refetches for: every dashboard data kind. */
const DASHBOARD_SYNC_KEYS: SyncKey[] = [
  "transactions",
  "bills",
  "goals",
  "readiness",
  "dashboard",
];

export default function Dashboard({
  profileData,
  initialTheme = "light",
  initialDialog = null,
  isGuest = false,
}: {
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
  /** Phase 3 deep-link (?dialog=transaction …): open the form on load. */
  initialDialog?: string | null;
  /** Phase 5: server-known guest session (the cookie is httpOnly, so
   * the client cannot detect it) — the Ask panel disables itself. */
  isGuest?: boolean;
}) {
  // Phase 1: the pill nav replaces the sidebar, and sign-out lives in
  // the header account menu. The wrapper keeps its data-theme seed so
  // the server render agrees with the stored theme; useWorkspaceTheme
  // follows the header toggle via a MutationObserver (navigation.tsx).
  const { theme } = useWorkspaceTheme(initialTheme);
  const today = todayIst();
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState(profileData);
  const [editingProfile, setEditingProfile] = useState(false);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<DialogKind | "budgets" | null>(null);
  // Phase 3 deep-link: open the requested dialog once, on first paint.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || !initialDialog) return;
    deepLinked.current = true;
    setDialog(initialDialog as DialogKind | "budgets");
  }, [initialDialog]);
  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);
  const [returnToTransactions, setReturnToTransactions] = useState(false);
  const budgets = useMemo(
    () => onboardingBudgets(data.profile!),
    [data.profile],
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const activity = useActivity<Transaction>("/api/transactions", [
    "transactions",
    "dashboard",
    "readiness",
  ]);
  const transactions = activity.items;
  // The bills fetch lives here so the same data feeds the bills panel,
  // the notification badge, and the notification centre.
  const bills = useActivity<Bill>("/api/bills", [
    "bills",
    "dashboard",
    "readiness",
  ]);
  // Fired price alerts join the same centre. This is a cheap
  // database-only read (no quote fetching); evaluation happens on the
  // market-overview load. Fail-open: a failed fetch just leaves the
  // alerts out — the bills still notify, and the market page still
  // shows the fired alerts.
  const firedAlerts = useActivity<FiredAlert>("/api/market/alerts");
  // Phase 3 §04 — the dashboard's portfolio section reuses the
  // Option A constellation + classic list (PortfolioSection); it
  // fetches the same summary the portfolio page reads.
  const portfolio = useMarketData<PortfolioSummary>(
    "/api/market/portfolio/summary",
    true,
    ["holdings", "portfolio", "market"],
  );
  // Budgets spend against the selected month: a past month counts its
  // whole month, the current month counts up to today.
  const budgetAsOf = useMemo(() => {
    const [year, monthIndex] = month.split("-").map(Number);
    const monthEnd = new Date(year!, monthIndex!, 0);
    const now = new Date(`${today}T12:00:00`);
    return dateKey(monthEnd) < today ? monthEnd : now;
  }, [month, today]);
  const currentBudgets = useMemo(
    () => budgetsWithSpending(budgets, transactions, budgetAsOf),
    [budgets, transactions, budgetAsOf],
  );
  // Phase 5: the Ask panel's chips come from this month's real data —
  // the most overspent category and the first savings goal — never
  // invented questions. With nothing to ground them in, the chat's
  // own generic list applies.
  const aiSuggestions = useMemo(() => {
    const overspent = currentBudgets
      .filter((budget) => budget.spent > budget.limit)
      .sort((a, b) => b.spent - b.limit - (a.spent - a.limit))[0];
    return suggestedQuestions({
      topOverspendCategory: overspent?.name ?? null,
      goalName: data.goals[0]?.name ?? null,
    });
  }, [currentBudgets, data.goals]);
  // Fix 7 — the global AI chat sidebar's page context: the
  // dashboard's own figures, from the same `netWorth` derivation the
  // hero and the Account Snapshot show (savings + holdings at current
  // value − debt), dispatched on the dock's event so the sidebar —
  // and the market dock, where it is mounted — can pre-fill with
  // them. Nothing dispatches while the net worth is unknown (the
  // portfolio is still loading or unpriced): the page never sends a
  // figure it does not itself show.
  const holdingsValue = portfolio.data?.totals.totalValue ?? null;
  const dashboardWorth = data.profile
    ? netWorth(data.profile, holdingsValue)
    : null;
  useEffect(() => {
    if (dashboardWorth === null || !data.profile) return;
    const { savings } = profileTotals(data.profile);
    const debt = cents(data.profile.existing_debt_total) / 100;
    window.dispatchEvent(
      new CustomEvent("finverse:ask-context", {
        detail: dashboardAskContext({
          netWorth: dashboardWorth,
          savings,
          holdingsValue: holdingsValue ?? 0,
          debt,
          questions: aiSuggestions,
        }),
      }),
    );
  }, [dashboardWorth, data.profile, holdingsValue, aiSuggestions]);
  // The Ask panel lives at /dashboard#insights — deep links there
  // (keyboard shortcut, bookmarks) must land on it. Next's
  // one-time hash scroll can fire before this streamed page
  // renders the target, leaving the user at the top — so the
  // dashboard re-asserts the scroll once the sections above it have
  // settled (a timed re-scroll drifts while slow fetches above keep
  // expanding the page). Never waits longer than 6s for a slow fetch.
  // Mount-only for the hash itself: plain in-page anchor clicks are
  // untouched.
  const contentSettled =
    !activity.loading && !bills.loading && !portfolio.loading;
  useEffect(() => {
    const hash = window.location.hash;
    if (!/^#[A-Za-z][\w-]*$/.test(hash)) return;
    let cancelled = false;
    const scroll = () => {
      if (cancelled) return;
      try {
        document.querySelector(hash)?.scrollIntoView({ block: "start" });
      } catch {
        // Not a usable selector — leave the scroll where it is.
      }
    };
    if (contentSettled) scroll();
    const timer = window.setTimeout(scroll, 6000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [contentSettled]);
  const notifications: DashboardNotification[] = useMemo(
    () => [
      ...billNotifications(bills.items, today),
      ...budgetNotifications(
        budgetsWithSpending(
          budgets,
          transactions,
          new Date(`${today}T12:00:00`),
        ),
      ),
      ...priceAlertNotifications(firedAlerts.items),
    ],
    [bills.items, budgets, transactions, firedAlerts.items, today],
  );
  const [autoPayNotice, setAutoPayNotice] = useState("");
  const autoPayRan = useRef(false);
  const aiChat = useRef<AiChatHandle>(null);
  // Stable callbacks, destructured so the auto-pay effect can list
  // them as dependencies without re-running when the dashboard
  // re-renders (the activity objects themselves are new each render).
  const retryTransactions = activity.retry;
  const retryBills = bills.retry;
  const retryAlerts = firedAlerts.retry;
  // Realtime sync (no SSE on Netlify functions): refetch the lists on
  // invalidation for any dashboard key, every 30s while the tab is
  // visible, and once when a hidden tab becomes visible again. The
  // soft refresh bumps the revision without flashing loading states.
  const refreshTransactions = activity.refresh;
  const refreshBills = bills.refresh;
  const refreshAlerts = firedAlerts.refresh;
  const refreshDashboard = useCallback(() => {
    refreshTransactions();
    refreshBills();
    refreshAlerts();
  }, [refreshTransactions, refreshBills, refreshAlerts]);
  useSyncedRefresh(DASHBOARD_SYNC_KEYS, refreshDashboard);
  const retryNotifications = useCallback(() => {
    retryBills();
    retryAlerts();
  }, [retryBills, retryAlerts]);

  // Auto-pay runs once per dashboard load: due auto-pay bills are
  // recorded as paid (payment + matching expense transaction). It is
  // best-effort — a failed run must never break the dashboard, and
  // the bills stay visible with their due labels either way. The run
  // records payments in FinVerse; it does not pay the provider.
  useEffect(() => {
    if (autoPayRan.current) return;
    autoPayRan.current = true;
    activityRequest<{ paid: { billId: string; name: string }[] }>(
      "/api/bills/auto-pay",
      {
        method: "POST",
        body: JSON.stringify({ today: todayIst() }),
      },
    )
      .then(({ paid }) => {
        if (!paid.length) return;
        setAutoPayNotice(
          `Auto-pay recorded ${paid.length === 1 ? "a payment" : `${paid.length} payments`} just now: ${paid.map((item) => item.name).join(", ")}.`,
        );
        retryBills();
        retryTransactions();
        // The run recorded bill payments and matching expense
        // transactions: other subscribers (readiness) need the same news.
        notifyChanged(["bills", "transactions", "dashboard", "readiness"]);
      })
      .catch(() => {
        // Swallowed on purpose: see the comment above.
      });
    // Both retry callbacks are stable, so this runs once; the ref
    // guard makes the run once-only even if they ever change.
  }, [retryBills, retryTransactions]);

  async function addTransaction(transaction: Omit<Transaction, "id">) {
    return activity.add(transaction);
  }

  async function updateTransaction(
    id: string,
    transaction: Omit<Transaction, "id">,
  ) {
    return activity.update(id, transaction);
  }

  async function removeTransaction(id: string) {
    await activity.remove(id);
  }

  function openTransactionEditor(
    transaction: Transaction,
    kind: "edit-transaction" | "remove-transaction",
  ) {
    setSelectedTransaction(transaction);
    setReturnToTransactions(dialog === "transactions");
    setDialog(kind);
  }

  function closeDialog() {
    if (
      (dialog === "edit-transaction" || dialog === "remove-transaction") &&
      returnToTransactions
    ) {
      setSelectedTransaction(null);
      setReturnToTransactions(false);
      setDialog("transactions");
    } else {
      setSelectedTransaction(null);
      setDialog(null);
    }
  }

  // Balance-history jump: set the dashboard month to the chosen
  // month, then scroll to and focus that month's transactions.
  function jumpToMonthTransactions(targetMonth: string) {
    setMonth(targetMonth);
    window.setTimeout(() => {
      const section = document.getElementById("recent-transactions");
      // Phase 6: reduced motion takes the instant jump, not the
      // smooth scroll (an explicit behavior overrides the global
      // scroll-behavior override).
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      section?.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "start",
      });
      section?.focus({ preventScroll: true });
    }, 60);
  }

  return (
    <div
      id="overview"
      data-fv-section="Overview"
      data-theme={theme}
      className={`${styles.root} dashboard min-h-screen bg-fv-canvas font-sans text-fv-ink`}
    >
      <a
        href="#dashboard-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-20 focus:z-50 focus:rounded-lg focus:bg-fv-volt focus:p-3 focus:text-[#122d28]"
      >
        Skip to dashboard
      </a>
      <div className={styles.trackerBody}>
        {/* Dashboard reorganisation (1 Dec 2026): ONE vertical rhythm.
          The activity tools sit at the top (above the hero), the hero
          (§01 Overview) is clearly first, then the numbered sections
          §02–§08 in order — every section numbered, nothing floating
          unlabelled, nothing important hidden in a collapsed element.
          Spacing is two values only: space-y-4 between top-level
          blocks (one section gap) and gap-3 / space-y-3 inside a
          section (one card gap). */}
        <main
          id="dashboard-content"
          className={`${styles.trackerMain} space-y-4`}
        >
          {autoPayNotice && (
            <div role="status" className={styles.notice}>
              <p className="text-sm leading-6">
                {autoPayNotice} FinVerse added them to your recorded expenses.
              </p>
              <button
                type="button"
                className="dash-small-button shrink-0"
                onClick={() => setAutoPayNotice("")}
                aria-label="Dismiss auto-pay notice"
              >
                Dismiss
              </button>
            </div>
          )}
          <Header
            month={month}
            onMonth={setMonth}
            query={query}
            onQuery={setQuery}
            onSearch={() => setDialog("transactions")}
            onAdd={() => setDialog("transaction")}
            onNotifications={() => setDialog("notifications")}
            notificationCount={notifications.length}
          />
          <TrackerOverview
            month={month}
            currentMonth={currentMonth}
            onMonth={setMonth}
            profile={data.profile!}
            transactions={transactions}
            goals={data.goals}
            loading={activity.loading}
            error={activity.error}
            onRetry={activity.retry}
            onReport={() => setDialog("report")}
            onAddMoney={() => setDialog("transaction")}
            holdingsValue={portfolio.data?.totals.totalValue ?? null}
            holdingsLoading={portfolio.loading}
          />
          <div className="space-y-3">
            <FvSectionHeader
              num="02"
              title="Bills due"
              sub="Upcoming bills · latest transactions"
              id="bills-due"
            />
            <section
              aria-label="Transactions and bills"
              className="grid items-start gap-3 lg:grid-cols-dashboard"
            >
              <div className="grid min-w-0 gap-3">
                <RecentTransactions
                  transactions={transactions}
                  loading={activity.loading}
                  error={activity.error}
                  onRetry={activity.retry}
                  month={month}
                  onAdd={() => setDialog("transaction")}
                  onSeeAll={() => {
                    setQuery("");
                    setDialog("transactions");
                  }}
                  onEdit={(transaction) =>
                    openTransactionEditor(transaction, "edit-transaction")
                  }
                  onRemove={(transaction) =>
                    openTransactionEditor(transaction, "remove-transaction")
                  }
                />
                <ExpenseEntry
                  onTransaction={addTransaction}
                  disabled={activity.loading || !!activity.error}
                  loadError={activity.error}
                  loading={activity.loading}
                  onRetryLoad={activity.retry}
                />
                <UpiReceiptWidget
                  transactions={transactions}
                  month={month}
                  loading={activity.loading}
                />
              </div>
              <UpcomingBills
                activity={bills}
                onPaymentRecorded={activity.retry}
              />
            </section>
          </div>
          <div className="space-y-3">
            <FvSectionHeader
              num="03"
              title="Goals"
              sub="Budgets and savings"
              id="goals"
            />
            <BudgetGaugeWidget
              budgets={currentBudgets}
              loading={activity.loading}
            />
            <PlanningCards
              budgets={currentBudgets}
              loading={activity.loading}
              error={activity.error}
              onRetry={activity.retry}
              month={month}
              goals={data.goals}
              onManage={() => setDialog("budgets")}
              onAdd={() => setDialog("goal")}
              onAskAboutGoal={(question) => {
                document
                  .getElementById("insights")
                  ?.scrollIntoView({ block: "start" });
                aiChat.current?.prepareQuestion(question);
              }}
              onGoalSavedAmount={(goalId, savedAmount) =>
                setData((current) => ({
                  ...current,
                  goals: current.goals.map((goal) =>
                    goal.id === goalId
                      ? { ...goal, saved_amount: savedAmount }
                      : goal,
                  ),
                }))
              }
            />
          </div>
          <div className="space-y-3">
            <FvSectionHeader
              num="04"
              title="Portfolio"
              sub="Constellation + holdings"
              id="portfolio"
            />
            <PortfolioSection
              summary={portfolio.data}
              loading={portfolio.loading}
              error={portfolio.error}
              onRetry={portfolio.refresh}
              cash={
                data.profile ? Number(data.profile.current_savings) : undefined
              }
            />
          </div>
          <div className="space-y-3">
            <FvSectionHeader
              num="05"
              title="Spending analysis"
              sub="Where it went"
              id="spending"
            />
            <SpendingAnalysis
              transactions={transactions}
              bills={bills.items}
              loading={activity.loading}
              error={activity.error}
              onRetry={activity.retry}
              month={month}
            />
          </div>
          <div className="space-y-3">
            <FvSectionHeader
              num="06"
              title="Cash flow history"
              sub="Balance history · planned expenses · net flow"
              id="cash-flow"
            />
            <section
              aria-label="Balance and planned expenses"
              className="grid gap-3 xl:grid-cols-dashboard"
            >
              <BalanceBreakdownCard
                transactions={transactions}
                loading={activity.loading}
                error={activity.error}
                onRetry={activity.retry}
                month={month}
                onMonth={setMonth}
                onJumpToMonth={jumpToMonthTransactions}
                profile={data.profile!}
                onEditProfile={() => setEditingProfile(true)}
              />
              <ExpenseBreakdownCard profile={data.profile!} />
            </section>
            <NetFlowWidget
              transactions={transactions}
              loading={activity.loading}
            />
          </div>
          <div className="space-y-3">
            <FvSectionHeader
              num="07"
              title="Financial insights"
              sub="What changed this month"
              id="financial-insights"
            />
            <FinanceInsights
              month={month}
              today={today}
              transactions={transactions}
              budgets={currentBudgets}
              available={!activity.loading && !activity.error}
            />
          </div>
          <div className="space-y-3">
            <FvSectionHeader
              num="08"
              title="Ask FinVerse"
              sub="About your money"
              id="ask-finverse"
            />
            <section
              id="insights"
              data-fv-section="Ask FinVerse"
              aria-label="FinVerse AI and investment readiness"
              className="grid scroll-mt-3 items-start gap-3 lg:grid-cols-2"
            >
              <div className="rounded-[22px] bg-fv-volt p-5 text-[#122d28] sm:p-6">
                <p className="font-mono text-[11px] font-medium tracking-[0.18em] uppercase opacity-70">
                  Ask anything / About your money
                </p>
                <AiChat
                  ref={aiChat}
                  suggestions={aiSuggestions}
                  guest={isGuest}
                />
              </div>
              <ReadinessCard />
            </section>
          </div>
        </main>
      </div>
      {(editingProfile || dialog === "goal") && (
        <FvDialog
          eyebrow="Goals"
          title={
            dialog === "goal"
              ? "Manage savings goals"
              : "Edit financial profile"
          }
          busy={profileSaving}
          onClose={() => {
            setEditingProfile(false);
            setDialog(null);
          }}
        >
          <FinancialProfileForm
            initialData={data}
            onSavingChange={setProfileSaving}
            initialStep={dialog === "goal" ? 2 : 0}
            onCancel={() => {
              setEditingProfile(false);
              setDialog(null);
            }}
            onSaved={(updated) => {
              setData(updated);
              // Goals are saved through the profile form (step 2): a goal
              // add/update/remove lands here, after a successful save.
              if (dialog === "goal") notifyChanged(["goals", "dashboard"]);
              setEditingProfile(false);
              setDialog(null);
            }}
          />
        </FvDialog>
      )}
      {dialog === "budgets" && (
        <BudgetEditor
          data={data}
          onClose={() => setDialog(null)}
          onSaved={(updated) => {
            setData(updated);
            setDialog(null);
          }}
        />
      )}
      {dialog && dialog !== "goal" && dialog !== "budgets" && (
        <DashboardDialog
          kind={dialog}
          onClose={closeDialog}
          transactions={transactions}
          transactionsLoading={activity.loading}
          transactionsError={activity.error}
          onRetryTransactions={activity.retry}
          notifications={notifications}
          notificationsLoading={bills.loading}
          notificationsError={bills.error}
          onRetryNotifications={retryNotifications}
          query={query}
          onQuery={setQuery}
          profile={data.profile!}
          month={month}
          bills={bills.items}
          onTransaction={addTransaction}
          editingTransaction={selectedTransaction}
          onEditTransaction={(transaction) =>
            openTransactionEditor(transaction, "edit-transaction")
          }
          onRemoveTransaction={(transaction) =>
            openTransactionEditor(transaction, "remove-transaction")
          }
          onTransactionEdit={updateTransaction}
          onTransactionRemove={removeTransaction}
        />
      )}
    </div>
  );
}
