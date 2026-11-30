"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { authClient } from "../../../auth/client";
import type { AuthUser } from "../../../auth/types";
import type { ProfileResponse } from "../../../lib/profile";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";

import { onboardingBudgets } from "../../../lib/onboarding";
import { type Transaction } from "./data";
import { Header, Sidebar, useWorkspaceTheme } from "./navigation";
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
import { Modal } from "./modal";
import type { DialogKind } from "./dashboard-dialog";
import TrackerOverview from "./tracker-overview";
import NetWorthHero from "./net-worth-hero";
import CashFlowStrip from "./cash-flow-strip";
import TodayBriefing from "./today-briefing";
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
  user,
  profileData,
  initialTheme = "dark",
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
}) {
  const router = useRouter();
  const { theme, toggleTheme } = useWorkspaceTheme(initialTheme);
  const today = todayIst();
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState(profileData);
  const [editingProfile, setEditingProfile] = useState(false);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<DialogKind | "budgets" | null>(null);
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
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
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
    await activity.add(transaction);
  }

  async function updateTransaction(
    id: string,
    transaction: Omit<Transaction, "id">,
  ) {
    await activity.update(id, transaction);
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
      section?.scrollIntoView({ behavior: "smooth", block: "start" });
      section?.focus({ preventScroll: true });
    }, 60);
  }

  async function signOut() {
    setSignOutError("");
    setIsSigningOut(true);

    try {
      const { error } = await authClient.signOut();
      if (error)
        throw new Error(
          error.message ?? "Unable to log out. Please try again.",
        );
      // TEMPORARY dev-only guest demo — remove before shipping. A
      // guest has no better-auth session, so the sign-out above does
      // not clear the guest cookie: delete it here, or a guest
      // revisiting /dashboard stays in guest mode. The endpoint is a
      // no-op without the cookie, so this is safe to call for every
      // sign-out; it is best-effort so a demo-endpoint failure can
      // never block a real Google sign-out. Fire-and-forget: a hung
      // demo-endpoint request must never delay navigation.
      fetch("/api/auth/guest", { method: "DELETE" }).catch(() => {});
      router.replace("/");
      router.refresh();
    } catch (error) {
      setSignOutError(
        error instanceof Error
          ? error.message
          : "Unable to log out. Please try again.",
      );
      setIsSigningOut(false);
    }
  }

  return (
    <div
      id="overview"
      data-theme={theme}
      className={`${styles.root} dashboard min-h-screen bg-dash-bg font-sans text-dash-text`}
    >
      <a
        href="#dashboard-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-20 focus:z-50 focus:rounded-lg focus:bg-dash-accent focus:p-3 focus:text-dash-bg"
      >
        Skip to dashboard
      </a>
      <div className={styles.trackerBody}>
        <Sidebar
          onTransactions={() => setDialog("transactions")}
          onReport={() => setDialog("report")}
          user={user}
          onSignOut={signOut}
          isSigningOut={isSigningOut}
          signOutError={signOutError}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <main
          id="dashboard-content"
          className={`${styles.trackerMain} space-y-3`}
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
          {/* Item 29: 12-column rhythm, money-importance order — briefing
              and hero first, then the tracker, then 2-column pairs. */}
          <TodayBriefing
            bills={bills.items}
            goals={data.goals}
            transactions={transactions}
            month={month}
            today={today}
            onSeeBills={() => {
              document
                .getElementById("bills-and-transactions")
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />
          <NetWorthHero
            profile={data.profile!}
            transactions={transactions}
            goals={data.goals}
          />
          <CashFlowStrip
            profile={data.profile!}
            transactions={transactions}
            month={month}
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
          />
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
          <section
            id="bills-and-transactions"
            aria-label="Transactions and bills"
            className="grid grid-cols-12 items-start gap-3"
          >
            <div className="col-span-12 grid min-w-0 gap-3 lg:col-span-7">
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
            </div>
            <div className="col-span-12 min-w-0 lg:col-span-5">
              <UpcomingBills
                activity={bills}
                onPaymentRecorded={activity.retry}
              />
            </div>
          </section>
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
          <SpendingAnalysis
            transactions={transactions}
            bills={bills.items}
            loading={activity.loading}
            error={activity.error}
            onRetry={activity.retry}
            month={month}
            onAddExpense={() => setDialog("transaction")}
          />
          <details className="dash-panel p-5">
            <summary className={`finance-panel-title ${styles.detailSummary}`}>
              Cash flow history and planned expenses
            </summary>
            <section
              aria-label="Balance and planned expenses"
              className="mt-3 grid gap-3 xl:grid-cols-dashboard"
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
          </details>
          <FinanceInsights
            month={month}
            today={today}
            transactions={transactions}
            budgets={currentBudgets}
            available={!activity.loading && !activity.error}
            onManageBudgets={() => setDialog("budgets")}
            emergencyGoalId={
              data.goals.find((goal) => goal.name === "Emergency fund")?.id ??
              null
            }
          />
          <section
            id="insights"
            aria-label="FinVerse AI and investment readiness"
            className="grid scroll-mt-3 grid-cols-12 items-start gap-3"
          >
            <div className="col-span-12 min-w-0 lg:col-span-7">
              <AiChat ref={aiChat} />
            </div>
            <div className="col-span-12 min-w-0 lg:col-span-5">
              <ReadinessCard />
            </div>
          </section>
        </main>
      </div>
      {(editingProfile || dialog === "goal") && (
        <Modal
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
        </Modal>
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
