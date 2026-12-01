"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { money } from "./data";
import { Icon, PanelHeading, ProgressBar } from "./ui";
import { ActivityError } from "./recent-transactions";
import { activityError, activityRequest } from "./use-activity";
import { useSyncedRefresh } from "../../../lib/activity-sync";
import {
  deriveDebtSummary,
  parseDebtSummaryResponse,
  parseDebtsResponse,
  topDebts,
  type Debt,
  type DebtSummary,
} from "../../../lib/debts";
import styles from "./dashboard.module.css";

/**
 * Debt cards (read-only): the dashboard card and the market overview
 * snapshot share one fetch and one presentational view. Both read
 * GET /api/debts and GET /api/debts/summary — the same endpoints the
 * /debts page uses, so guest fixtures flow through unchanged and
 * mutations stay server-side read-only for guests. There are no
 * add/pay buttons here: the /debts page owns mutations, these cards
 * only link to it.
 */

function useDebts() {
  const [debts, setDebts] = useState<Debt[] | null>(null);
  const [summary, setSummary] = useState<DebtSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  // Refetch on dashboard invalidation and on the 30s visible-tab
  // poll, without flashing the loading state (same pattern as the
  // readiness card). The card subscribes to "dashboard" because a
  // debt change notifies both "debts" and "dashboard".
  useSyncedRefresh(["dashboard"], () => setRevision((value) => value + 1));

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      activityRequest<unknown>("/api/debts"),
      activityRequest<unknown>("/api/debts/summary"),
    ])
      .then(([listResult, summaryResult]) => {
        if (!active) return;
        if (listResult.status === "rejected") throw listResult.reason;
        const parsed = parseDebtsResponse(listResult.value);
        if (parsed === null) {
          throw new Error(
            "The debts service returned an unexpected response. Please try again.",
          );
        }
        setDebts(parsed);
        // A missing or unusable summary never blanks the card: the
        // list alone determines what is owed and the monthly EMI.
        const parsedSummary =
          summaryResult.status === "fulfilled"
            ? parseDebtSummaryResponse(summaryResult.value)
            : null;
        setSummary(parsedSummary ?? deriveDebtSummary(parsed));
        setError("");
      })
      .catch((caught: unknown) => {
        if (active) setError(activityError(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  function retry() {
    setLoading(true);
    setError("");
    setRevision((value) => value + 1);
  }

  return { debts, summary, loading, error, retry };
}

/** Pure view, so tests can render every state without fetching. */
export function DebtCardView({
  debts,
  summary,
  loading,
  error,
  onRetry,
  variant,
}: {
  debts: Debt[] | null;
  summary: DebtSummary | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  /** "full" lists the largest debts; "compact" is totals only. */
  variant: "full" | "compact";
}) {
  const resolvedSummary = summary ?? (debts ? deriveDebtSummary(debts) : null);
  const largest = debts ? topDebts(debts) : [];
  const activeCount = debts
    ? debts.filter((debt) => debt.remainingAmount > 0).length
    : 0;
  return (
    <article
      className="dash-panel flex min-w-0 flex-col p-5"
      aria-label={variant === "full" ? "Debts" : "Debts at a glance"}
      aria-busy={loading}
    >
      <PanelHeading
        icon="wallet"
        title={variant === "full" ? "Debts" : "Debts at a glance"}
      />
      {loading ? (
        <p role="status" className="py-5 text-center text-xs text-dash-muted">
          Loading your debts…
        </p>
      ) : error ? (
        <ActivityError error={error} onRetry={onRetry} />
      ) : !debts || debts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-5 text-center">
          <span className="surface-inset grid size-10 place-items-center border text-dash-accent">
            <Icon name="wallet" className="size-5" />
          </span>
          <p className="text-sm font-medium">No debts to pay off</p>
          <p className="max-w-64 text-xs leading-6 text-dash-muted">
            Add a debt on the debts page to track what you still owe, your
            monthly EMI, and your payoff progress here.
          </p>
          <Link className="dash-small-button mt-2" href="/debts">
            Go to the debts page
          </Link>
        </div>
      ) : (
        resolvedSummary && (
          <div className="mt-3 flex-1">
            <div className="grid grid-cols-2 gap-3">
              <div className={styles.mini}>
                <p className={styles.miniLabel}>
                  Total remaining · {activeCount} active debt
                  {activeCount === 1 ? "" : "s"}
                </p>
                <p className={styles.miniValue}>
                  {money(resolvedSummary.totalRemaining)}
                </p>
              </div>
              <div className={styles.mini}>
                <p className={styles.miniLabel}>Monthly EMI</p>
                <p className={styles.miniValue}>
                  {money(resolvedSummary.totalMonthlyEmi)}
                </p>
              </div>
            </div>
            <div className="mt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-medium text-dash-text">
                  Payoff progress
                </span>
                <span className="text-dash-muted">
                  {Math.round(resolvedSummary.payoffProgress)}% paid off
                </span>
              </div>
              <div className="mt-2">
                <ProgressBar
                  value={resolvedSummary.payoffProgress}
                  label="Payoff progress"
                  tone="accent"
                />
              </div>
            </div>
            {variant === "full" && largest.length > 0 && (
              <div className="mt-4 border-t border-dash-border pt-3">
                <p className="mb-2 text-xs text-dash-muted">
                  Largest debts · {largest.length}
                </p>
                <ul className="space-y-2">
                  {largest.map((debt) => (
                    <li
                      key={debt.id}
                      className="flex min-h-10 items-center gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-xs font-medium"
                          title={debt.name}
                        >
                          {debt.name}
                        </p>
                        <p className="mt-1 text-xs text-dash-muted">
                          {debt.lender}
                          {debt.lender ? " · " : ""}
                          EMI {money(debt.emiAmount)}/mo
                          {debt.dueDay > 0 ? ` · due day ${debt.dueDay}` : ""}
                        </p>
                      </div>
                      <p className="shrink-0 font-mono text-xs">
                        {money(debt.remainingAmount)}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-4 border-t border-dash-border pt-3 text-xs">
              <Link
                className="text-dash-accent underline underline-offset-2"
                href="/debts"
              >
                View all debts →
              </Link>
            </p>
          </div>
        )
      )}
    </article>
  );
}

/** Dashboard debt card: totals, payoff progress, largest debts. */
export default function DebtCard() {
  const { debts, summary, loading, error, retry } = useDebts();
  return (
    <DebtCardView
      debts={debts}
      summary={summary}
      loading={loading}
      error={error}
      onRetry={retry}
      variant="full"
    />
  );
}

/** Market overview debt snapshot: totals and payoff progress only. */
export function DebtSnapshotCard() {
  const { debts, summary, loading, error, retry } = useDebts();
  return (
    <DebtCardView
      debts={debts}
      summary={summary}
      loading={loading}
      error={error}
      onRetry={retry}
      variant="compact"
    />
  );
}
