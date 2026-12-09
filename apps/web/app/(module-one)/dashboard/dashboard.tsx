"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearDeepLinkParams } from "../../../lib/deep-link";
import type { ProfileResponse } from "../../../lib/profile";
import { cents, netWorth, profileTotals } from "../../../lib/profile";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";

import { onboardingBudgets } from "../../../lib/onboarding";
import { type Transaction } from "./data";
import { Header, useWorkspaceTheme } from "./navigation";
import RecentTransactions from "./recent-transactions";
import UpcomingBills, { type Bill } from "./upcoming-bills";
import FinanceInsights from "./finance-insights";
import ExpenseEntry from "./expense-entry";
import { useActivity, activityRequest } from "./use-activity";
import type { SubmitOptions } from "../../../lib/idempotency.ts";
import {
  notifyChanged,
  useSyncedRefresh,
  type SyncKey,
} from "../../../lib/activity-sync";
import { budgetsWithSpending, dateKey } from "./spending-data";
import {
  billNotifications,
  budgetNotifications,
  buildWeeklySummary,
  priceAlertNotifications,
  readNotificationPrefs,
  type DashboardNotification,
  type WeeklySummary,
} from "../../../lib/notifications";
import type { FiredAlert } from "../../../lib/market";
import { todayIst } from "../../../lib/market";
import { dashboardAskContext, suggestedQuestions } from "../../../lib/ai";
import { FvDialog } from "../../../components/fv-dialog";
import type { DialogKind } from "./dashboard-dialog";
import { TopUpDialog } from "./topup-dialog";
import TrackerOverview, { GoalProgress } from "./tracker-overview";
import BudgetStatusStrip from "./budget-status-strip";
import { UpiReceiptWidget } from "./widgets-strip";
import { FvSectionHeader } from "../../../components/fv-money";
import { PageCustomizer } from "../../../components/page-customizer";
import { useMarketData } from "../../(module-two)/market/market-data";
import type { PortfolioSummary } from "../../../lib/market";
import styles from "./dashboard.module.css";
import trackerStyles from "./tracker-overview.module.css";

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
  initialRecordId = null,
  initialTopUpOrder = null,
  mockPaymentsEnabled = false,
}: {
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
  /** Phase 3 deep-link (?dialog=transaction …): open the form on load. */
  initialDialog?: string | null;
  /**
   * Item 6 (command palette): the record id for the edit deep-links
   * (?dialog=edit-transaction&id=… / ?dialog=bill-edit&id=…).
   */
  initialRecordId?: string | null;
  /**
   * Cashfree Phase C: the order id from a top-up return
   * (?topup=done&order=fv_…) — shows the payment status dialog.
   */
  initialTopUpOrder?: string | null;
  /** Mock (demo) gateway flag, server-passed (MOCK_PAYMENTS_ENABLED). */
  mockPaymentsEnabled?: boolean;
}) {
  // Phase 1: the pill nav replaces the sidebar, and sign-out lives in
  // the header account menu. The wrapper keeps its data-theme seed so
  // the server render agrees with the stored theme; useWorkspaceTheme
  // follows the header toggle via a MutationObserver (navigation.tsx).
  const { theme } = useWorkspaceTheme(initialTheme);
  const router = useRouter();
  const pathname = usePathname();
  const today = todayIst();
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState(profileData);
  const [editingProfile, setEditingProfile] = useState(false);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<DialogKind | "budgets" | "topup" | null>(
    null,
  );
  // Cashfree Phase C: a top-up return (?topup=done&order=…) opens
  // the status dialog once; closing it strips the trigger params.
  const [topUpReturn, setTopUpReturn] = useState<string | null>(
    initialTopUpOrder,
  );
  // Phase 3 deep-link: open the requested dialog once, on first paint.
  // Item 6: "bill" / "bill-edit" are not DashboardDialog kinds — they
  // are forwarded to the bills section (UpcomingBills), which owns the
  // add/edit bill forms. "edit-transaction" waits for the transactions
  // to load (see the adjustment below) so it can select the record.
  // The guard is render-phase state, not an effect: the
  // react-hooks/set-state-in-effect rule forbids the synchronous
  // setDialog call an effect would need, so the adjustment happens
  // during render — the documented "adjusting state when a prop
  // changes" pattern. Closing a deep-linked dialog strips ?dialog=
  // from the URL (see closeDialog), which resets the guard so picking
  // the same action again reopens it.
  const [prevInitialDialog, setPrevInitialDialog] = useState(initialDialog);
  if (prevInitialDialog !== initialDialog) {
    setPrevInitialDialog(initialDialog);
    if (
      initialDialog &&
      initialDialog !== "bill" &&
      initialDialog !== "bill-edit" &&
      initialDialog !== "edit-transaction"
    ) {
      setDialog(initialDialog as DialogKind | "budgets");
    }
  }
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
  // Item 6 — edit-transaction deep-link: once the transactions have
  // loaded, select the record and open its edit form. An unknown id
  // (deleted elsewhere) falls back to the transactions list. Same
  // render-phase adjustment as the dialog above (no setState in an
  // effect): the guard resets when the trigger clears, so the action
  // reopens on a repeat pick.
  const editKey =
    initialDialog === "edit-transaction" && initialRecordId
      ? `edit:${initialRecordId}`
      : null;
  const [handledEditKey, setHandledEditKey] = useState<string | null>(null);
  if (editKey) {
    if (handledEditKey !== editKey && !activity.loading) {
      setHandledEditKey(editKey);
      const found = activity.items.find((item) => item.id === initialRecordId);
      if (found) {
        setSelectedTransaction(found);
        setDialog("edit-transaction");
      } else {
        setDialog("transactions");
      }
    }
  } else if (handledEditKey !== null) {
    setHandledEditKey(null);
  }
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
  // The portfolio summary fetch stays even though the Portfolio
  // section is gone (1 Dec 2026 restructure): the hero net worth and
  // the Invested pot derive from its holdings value, via netWorth().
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
  // Item 13 — the settings toggles gate this centre: the prefs are
  // read once per dashboard mount (changing them means visiting
  // Settings, which remounts this page on return). Bills off removes
  // bill reminders, alerts off removes fired price alerts; budgets
  // have no toggle and always show.
  const [notifPrefs] = useState(() => readNotificationPrefs());
  const notifications: DashboardNotification[] = useMemo(
    () => [
      ...(notifPrefs.bills ? billNotifications(bills.items, today) : []),
      ...budgetNotifications(
        budgetsWithSpending(
          budgets,
          transactions,
          new Date(`${today}T12:00:00`),
        ),
      ),
      ...(notifPrefs.alerts ? priceAlertNotifications(firedAlerts.items) : []),
    ],
    [bills.items, budgets, transactions, firedAlerts.items, today, notifPrefs],
  );
  // Item 13 — in-app weekly summary, from the same real data as the
  // feed. Shown only while the weekly toggle is on.
  const weeklySummary: WeeklySummary = useMemo(
    () =>
      buildWeeklySummary(bills.items, firedAlerts.items, transactions, today),
    [bills.items, firedAlerts.items, transactions, today],
  );
  const [autoPayNotice, setAutoPayNotice] = useState("");
  const autoPayRan = useRef(false);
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

  async function addTransaction(
    transaction: Omit<Transaction, "id">,
    options?: SubmitOptions,
  ) {
    return activity.add(transaction, options);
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
      // Item 6 — a deep-linked dialog consumed its ?dialog= trigger;
      // strip it so picking the same palette action again reopens
      // the form instead of no-op navigating to the URL already shown.
      clearDeepLinkParams(router, pathname, ["dialog", "id"]);
    }
  }

  // Item 6 — same trigger cleanup for the goal and budgets dialogs,
  // which close without going through closeDialog.
  function closeOverlayDialog() {
    setEditingProfile(false);
    setDialog(null);
    clearDeepLinkParams(router, pathname, ["dialog", "id"]);
  }

  // Cashfree Phase C: close the top-up return dialog and strip its
  // trigger params, so a refresh does not reopen it.
  function closeTopUpReturn() {
    setTopUpReturn(null);
    clearDeepLinkParams(router, pathname, ["topup", "order"]);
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
        {/* Dashboard restructure (1 Dec 2026): the page is the at-a-glance
          core only — §01 Overview (hero + metrics + balance + expense +
          snapshot), §02 Bills & transactions, §03 Goals at a glance
          (compact strip; the full manager lives on the Goals page),
          §04 Insights. Duplicates are gone: the on-page AI panel and
          the ReadinessCard (AI chat lives globally), the Portfolio
          section (Portfolio page), Spending analysis and Cash flow
          history (they repeated §01), and the full Goals manager
          (Goals page). ONE vertical rhythm: space-y-4 between
          top-level blocks, gap-2 inside a section (compact rhythm,
          9 Dec 2026; the band/header gaps live in dashboard.module.css). */}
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
          {/* Editorial bands (2 Dec 2026): §01 Overview is the first
            band (cream) — the hero, metrics, pace, balance, expense
            and snapshot all live inside it now, flat on the band,
            not as separate cards. */}
          <div className="fv-band fv-band--cream">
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
              onAddMoney={() => setDialog("topup")}
              holdingsValue={portfolio.data?.totals.totalValue ?? null}
              holdingsLoading={portfolio.loading}
            />
          </div>
          {/* A2 restore (2 Dec 2026): budget status at a glance, between
            §01 and §02 — the strip reads the same currentBudgets the
            notifications already use, for the selected month. */}
          <div className="fv-band fv-band--sage">
            <BudgetStatusStrip
              budgets={currentBudgets}
              month={month}
              onManage={() => setDialog("budgets")}
            />
          </div>
          <div className="fv-band fv-band--paper">
            <FvSectionHeader
              num="02"
              title="Bills & transactions"
              sub="Upcoming bills · latest transactions"
              id="bills-due"
              cardTitle="Bills & transactions"
            />
            <section
              aria-label="Transactions and bills"
              className="grid gap-2 lg:grid-cols-dashboard"
            >
              <div className="grid min-w-0 gap-2">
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
                mockPaymentsEnabled={mockPaymentsEnabled}
                activity={bills}
                onPaymentRecorded={activity.retry}
                initialDialog={initialDialog === "bill" ? "add" : undefined}
                initialBillId={
                  initialDialog === "bill-edit" ? initialRecordId : null
                }
              />
            </section>
          </div>
          <div className="fv-band fv-band--forest">
            <FvSectionHeader
              num="03"
              title="Goals at a glance"
              sub="Saving progress · full manager on the Goals page"
              id="goals"
              cardTitle="Goals at a glance"
            />
            <section
              aria-label="Saving goals at a glance"
              className={`${styles.goalsStrip} mt-2 text-fv-ink`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
                  Savings goals
                </h3>
                <Link
                  href="/goals"
                  className="text-sm font-semibold text-fv-ink underline decoration-fv-hairline underline-offset-4 hover:decoration-fv-ink"
                >
                  View all goals →
                </Link>
              </div>
              {data.goals.length > 0 ? (
                <>
                  <div className={trackerStyles.goals}>
                    {data.goals.slice(0, 3).map((goal) => (
                      <GoalProgress
                        key={goal.id ?? goal.name}
                        goal={goal}
                        month={month}
                      />
                    ))}
                    <div className={trackerStyles.goalScale} aria-hidden="true">
                      <span>0%</span>
                      <span>50%</span>
                      <span>100%</span>
                    </div>
                  </div>
                  {data.goals.length > 3 && (
                    <p className="mt-2 text-xs text-fv-muted">
                      +{data.goals.length - 3} more on the Goals page.
                    </p>
                  )}
                </>
              ) : (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-fv-muted">
                    No savings goals yet — set one and watch it fill up here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDialog("goal")}
                    className="fv-on-volt inline-flex min-h-10 items-center gap-1.5 rounded-full bg-fv-volt px-4 py-2 text-sm font-bold"
                  >
                    Add a goal
                  </button>
                </div>
              )}
            </section>
          </div>
          <div className="fv-band fv-band--cream">
            <FvSectionHeader
              num="04"
              title="Financial insights"
              sub="What changed this month"
              id="financial-insights"
              cardTitle="Financial insights"
            />
            <FinanceInsights
              month={month}
              today={today}
              transactions={transactions}
              budgets={currentBudgets}
              available={!activity.loading && !activity.error}
            />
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
          onClose={() => closeOverlayDialog()}
        >
          <FinancialProfileForm
            initialData={data}
            onSavingChange={setProfileSaving}
            initialStep={dialog === "goal" ? 2 : 0}
            onCancel={() => closeOverlayDialog()}
            onSaved={(updated) => {
              setData(updated);
              // Goals are saved through the profile form (step 2): a goal
              // add/update/remove lands here, after a successful save.
              if (dialog === "goal") notifyChanged(["goals", "dashboard"]);
              closeOverlayDialog();
            }}
          />
        </FvDialog>
      )}
      {dialog === "budgets" && (
        <BudgetEditor
          data={data}
          onClose={() => closeOverlayDialog()}
          onSaved={(updated) => {
            setData(updated);
            closeOverlayDialog();
          }}
        />
      )}
      {dialog &&
        dialog !== "goal" &&
        dialog !== "budgets" &&
        dialog !== "topup" && (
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
            weeklySummary={weeklySummary}
            weeklyOn={notifPrefs.weekly}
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
      {/* Cashfree Phase C — real wallet top-up (form) or the return
          status after a Cashfree checkout (?topup=done&order=…). */}
      {dialog === "topup" && (
        <TopUpDialog
          mockPaymentsEnabled={mockPaymentsEnabled}
          onClose={closeDialog}
          onCredited={() => notifyChanged(["transactions", "dashboard"])}
        />
      )}
      {dialog !== "topup" && topUpReturn && (
        <TopUpDialog
          orderId={topUpReturn}
          onClose={closeTopUpReturn}
          onCredited={() => notifyChanged(["transactions", "dashboard"])}
        />
      )}
      <PageCustomizer />
    </div>
  );
}
