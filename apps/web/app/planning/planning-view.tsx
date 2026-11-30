"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { AuthUser } from "../../auth/types";
import { cents, profileTotals, type ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { Money, formatINR } from "../../lib/money";
import { PanelHeading } from "../(module-one)/dashboard/ui";
import AppShell from "../(module-one)/dashboard/app-shell";
import {
  buildMonthlyPlan,
  rebalancePlan,
  type PlanAllocation,
} from "../../lib/planning";

/**
 * Planning hub (items 75, 78): one monthly plan joining goals +
 * emergency fund + debt + surplus. The parts sum exactly to the
 * surplus, and the page says so — with a visible warning when they
 * don't. Editing any part re-balances visibly. Tax & Compliance is
 * an honest "coming soon" section: scope listed, no fake UI.
 */
export default function PlanningView({
  user,
  profileData,
  initialTheme = "dark",
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
}) {
  const profile = profileData.profile;
  const goals = profileData.goals;
  const plan = useMemo(
    () => (profile ? profileTotals(profile) : null),
    [profile],
  );
  const surplus = plan?.surplus ?? 0;
  const debt = profile ? cents(profile.existing_debt_total) / 100 : 0;
  const topGoal = goals[0] ?? null;

  const defaultAllocations = useMemo((): PlanAllocation[] => {
    if (!plan) return [];
    const emergency = Math.min(Math.max(0, Math.round(surplus * 0.35)), 10000);
    const goalShare = topGoal ? Math.round(surplus * 0.45) : 0;
    const debtShare = debt > 0 ? Math.round(surplus * 0.2) : 0;
    const investments = Math.max(
      0,
      Math.round(surplus - emergency - goalShare - debtShare),
    );
    const list: PlanAllocation[] = [
      { id: "emergency", label: "Emergency fund", amount: emergency },
    ];
    if (topGoal) {
      list.push({
        id: "goal",
        label: `${topGoal.name} (goal)`,
        amount: goalShare,
      });
    }
    if (debt > 0) {
      list.push({ id: "debt", label: "Debt payoff", amount: debtShare });
    }
    list.push({ id: "investments", label: "Investments", amount: investments });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [allocations, setAllocations] =
    useState<PlanAllocation[]>(defaultAllocations);
  const summary = buildMonthlyPlan(surplus, allocations);
  const total = summary.total;

  function setAmount(id: string, amount: number) {
    setAllocations((current) =>
      current.map((item) =>
        item.id === id
          ? { ...item, amount: Math.max(0, Math.round(amount)) }
          : item,
      ),
    );
  }

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      active="planning"
      title="Planning"
      subtitle="One monthly plan: your surplus, split across everything that matters — and nothing else."
    >
      {!profile && (
        <div className="dash-panel p-5">
          <p className="text-sm text-dash-text">
            Complete your financial profile to build your monthly plan.
          </p>
        </div>
      )}
      {profile && plan && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <section className="dash-panel p-5" aria-label="Monthly plan">
            <PanelHeading icon="wallet" title="Your monthly plan" />
            <p className="mt-2 text-sm text-dash-muted">
              Monthly income {<Money value={plan.income} />} · expenses{" "}
              {<Money value={plan.expenses} />} · savings target{" "}
              {<Money value={plan.target} />}
            </p>
            <p className="mt-3 text-lg">
              Surplus to plan with:{" "}
              <strong className="font-mono">{<Money value={surplus} />}</strong>
            </p>
            <ul className="mt-4 space-y-4">
              {allocations.map((item) => (
                <li key={item.id}>
                  <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>{item.label}</span>
                    <span className="flex items-center gap-1">
                      ₹
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={item.amount}
                        onChange={(event) =>
                          setAmount(item.id, Number(event.target.value))
                        }
                        className="dash-input w-32 text-right font-mono"
                        aria-label={`${item.label} amount in rupees`}
                      />
                    </span>
                  </label>
                  <div
                    className="progress-track mt-2 h-2 overflow-hidden rounded-full"
                    role="progressbar"
                    aria-label={`${item.label} share of surplus`}
                    aria-valuenow={
                      surplus > 0
                        ? Math.min(
                            100,
                            Math.max(
                              0,
                              Math.floor((item.amount / surplus) * 100),
                            ),
                          )
                        : 0
                    }
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full rounded-full bg-dash-accent"
                      style={{
                        width: `${surplus > 0 ? Math.min(100, (item.amount / surplus) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            <div
              className="mt-5 flex flex-wrap items-baseline justify-between gap-2 border-t border-dash-border pt-4"
              aria-live="polite"
            >
              <p className="text-sm">
                Planned:{" "}
                <strong className="font-mono">{<Money value={total} />}</strong>{" "}
                of{" "}
                <strong className="font-mono">
                  {<Money value={surplus} />}
                </strong>
              </p>
              {summary.balanced ? (
                <p className="text-sm font-medium text-dash-accent">
                  Balanced — every rupee of surplus has a job.
                </p>
              ) : (
                <p role="alert" className="text-sm font-medium text-dash-red">
                  {summary.remainder > 0
                    ? `${formatINR(summary.remainder)} of surplus is unplanned.`
                    : `${formatINR(-summary.remainder)} over the surplus — trim a part.`}
                </p>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="dash-small-button"
                onClick={() =>
                  setAllocations((current) => rebalancePlan(surplus, current))
                }
                disabled={summary.balanced}
              >
                Balance to surplus
              </button>
              <Link className="dash-small-button" href="/readiness">
                See how this moves your readiness
              </Link>
            </div>
            <p className="mt-3 text-xs text-dash-muted">
              This plan is a planning view, not a transfer — no money moves
              here. “Balance to surplus” puts the difference on Investments.
            </p>
          </section>

          <div className="grid gap-3">
            <section
              className="dash-panel p-5"
              aria-label="Your goals in the plan"
            >
              <PanelHeading icon="pig" title="Goals in this plan" />
              {goals.length === 0 ? (
                <p className="mt-3 text-sm text-dash-muted">
                  No savings goals yet.{" "}
                  <Link className="text-dash-accent" href="/goals">
                    Add your first goal
                  </Link>
                  .
                </p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {goals.map((goal) => (
                    <li
                      key={goal.id ?? goal.name}
                      className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
                    >
                      <a
                        className="font-medium hover:text-dash-accent"
                        href={
                          goal.id
                            ? `/goals/${encodeURIComponent(goal.id)}`
                            : "/goals"
                        }
                      >
                        {goal.name}
                      </a>
                      <span className="font-mono text-xs text-dash-muted">
                        {
                          <Money
                            value={cents(goal.saved_amount ?? "0") / 100}
                          />
                        }{" "}
                        of {<Money value={Number(goal.target_amount)} />} · by{" "}
                        {new Date(
                          `${goal.target_date}T12:00:00`,
                        ).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              className="dash-panel p-5"
              aria-label="Tax and compliance, coming soon"
            >
              <PanelHeading icon="file" title="Tax & Compliance" />
              <p className="mt-3 inline-flex rounded-full border border-dash-border px-2 py-0.5 text-xs font-medium">
                Coming soon — not built yet
              </p>
              <p className="mt-3 text-sm leading-6 text-dash-muted">
                The Tax &amp; Compliance module is planned as a later phase.
                When it ships it will cover: old vs new regime comparison, a
                capital-gains summary from your recorded trades, and ELSS
                tracking. There is nothing to fill in here yet — this section
                lists the scope so you know what is coming.
              </p>
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
