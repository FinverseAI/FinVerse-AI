"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { AuthUser } from "../../auth/types";
import { cents, profileTotals, type ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { Money, formatINR } from "../../lib/money";
import { PanelHeading } from "../(module-one)/dashboard/ui";
import AppShell from "../(module-one)/dashboard/app-shell";
import {
  buildMonthlyPlan,
  defaultPlanAllocations,
  rebalancePlan,
  type PlanAllocation,
} from "../../lib/planning";
import { MonthPills, ProofStrip } from "../../components/fv-money";
import { todayIst } from "../../lib/market";
import {
  activityError,
  activityRequest,
} from "../(module-one)/dashboard/use-activity";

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
  initialTheme = "light",
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
}) {
  const [walletBalance, setWalletBalance] = useState<number | null>(null);

  // Cashfree Phase C — the real wallet balance, so the plan can be
  // weighed against money already set aside. Guests get nothing
  // (the endpoint refuses the demo); a failed load hides the line.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/payments/wallet", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { balanceMinor?: number } | null) => {
        if (!cancelled && data && typeof data.balanceMinor === "number") {
          setWalletBalance(data.balanceMinor);
        }
      })
      .catch(() => {
        // The wallet line is additive; the plan works without it.
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const profile = profileData.profile;
  const goals = profileData.goals;
  const plan = useMemo(
    () => (profile ? profileTotals(profile) : null),
    [profile],
  );
  const surplus = plan?.surplus ?? 0;
  const debt = profile ? cents(profile.existing_debt_total) / 100 : 0;
  const topGoal = goals[0] ?? null;

  // Phase 3 — the month pill row is the period control. The plan is
  // monthly and recurring, so the pills pick which month the plan
  // describes; the split itself comes from the saved profile.
  const currentMonth = todayIst().slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const pillMonths = useMemo(() => {
    const keys: string[] = [];
    let key = currentMonth;
    for (let i = 0; i < 6; i++) {
      keys.push(key);
      const [year, monthIndex] = key.split("-").map(Number);
      const prev = new Date(year!, monthIndex! - 2, 1);
      key = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
    }
    return keys.map((item) => ({
      key: item,
      name: new Date(`${item}-01T12:00:00`).toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
      }),
    }));
  }, [currentMonth]);

  // Phase 3, §7 #5 — one row per goal: the default split merges the
  // emergency slice and the top-goal slice when the top goal IS the
  // Emergency fund (see defaultPlanAllocations in lib/planning.ts).
  const defaultAllocations = useMemo(
    (): PlanAllocation[] =>
      plan ? defaultPlanAllocations(surplus, topGoal, debt) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan],
  );
  const [allocations, setAllocations] =
    useState<PlanAllocation[]>(defaultAllocations);
  const summary = buildMonthlyPlan(surplus, allocations);
  const total = summary.total;

  // Monthly plan persistence (missing-functionality audit, 4 Dec
  // 2026): the plan is stored per month at PUT /api/planning/plan
  // and reloaded when the month changes. Guests keep the old
  // useState-only behaviour — guest writes are refused by design, so
  // no fetch or save ever runs for them.
  const isGuest = user?.email === "guest@finverse.demo";
  const [saveState, setSaveState] = useState<
    "idle" | "loading" | "saving" | "saved" | "error"
  >("idle");
  const [saveError, setSaveError] = useState("");
  const [dirty, setDirty] = useState(false);
  // The month/guest/plan switch resets the editor synchronously
  // during render (the documented "adjusting state when a prop
  // changes" pattern — the set-state-in-effect rule forbids doing it
  // in the fetch effect below); the effect itself only fetches, and
  // its promise callbacks set state, which the rule allows.
  const [prevLoad, setPrevLoad] = useState({
    month,
    isGuest,
    plan,
  });
  if (
    prevLoad.month !== month ||
    prevLoad.isGuest !== isGuest ||
    prevLoad.plan !== plan
  ) {
    setPrevLoad({ month, isGuest, plan });
    if (plan) {
      if (isGuest) {
        setAllocations(defaultAllocations);
        setSaveState("idle");
      } else {
        setSaveState("loading");
      }
      setDirty(false);
    }
  }
  const loadSeq = useRef(0);
  useEffect(() => {
    if (!plan || isGuest) return;
    const seq = ++loadSeq.current;
    activityRequest<{
      month: string;
      allocations: { key: string; label: string; amount: number }[];
    }>(`/api/planning/plan?month=${encodeURIComponent(month)}`)
      .then((data) => {
        if (loadSeq.current !== seq) return;
        // A saved plan wins; a month with no saved plan falls back
        // to the defaults, exactly as before this shipped.
        setAllocations(
          data.allocations.length
            ? data.allocations.map((item) => ({
                id: item.key,
                label: item.label,
                amount: item.amount,
              }))
            : defaultAllocations,
        );
        setSaveState("idle");
      })
      .catch((caught: unknown) => {
        if (loadSeq.current !== seq) return;
        setAllocations(defaultAllocations);
        setSaveState("error");
        setSaveError(activityError(caught));
      });
    // defaultAllocations is derived from the profile (stable per
    // profile); month + guest are the real reload triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, isGuest, plan]);

  async function savePlan() {
    if (isGuest || saveState === "saving") return;
    setSaveState("saving");
    setSaveError("");
    try {
      await activityRequest(
        `/api/planning/plan?month=${encodeURIComponent(month)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            allocations: allocations.map((item) => ({
              key: item.id,
              label: item.label,
              amount: item.amount,
            })),
          }),
        },
      );
      setSaveState("saved");
      setDirty(false);
    } catch (caught: unknown) {
      setSaveState("error");
      setSaveError(activityError(caught));
    }
  }

  function setAmount(id: string, amount: number) {
    setAllocations((current) =>
      current.map((item) =>
        item.id === id
          ? { ...item, amount: Math.max(0, Math.round(amount)) }
          : item,
      ),
    );
    setDirty(true);
    setSaveState((current) => (current === "saved" ? "idle" : current));
  }

  // "Review your plan" checks — each one reads the plan as it stands.
  const monthLabel = new Date(`${month}-01T12:00:00`).toLocaleDateString(
    "en-IN",
    { month: "long", year: "numeric" },
  );
  const checks = plan
    ? [
        {
          label: "Every rupee of surplus has a job",
          ok: summary.balanced,
          detail: summary.balanced
            ? "Planned equals surplus."
            : `${formatINR(Math.abs(summary.remainder))} ${summary.remainder > 0 ? "unplanned" : "over the surplus"}.`,
        },
        {
          label: "Emergency fund gets its share",
          ok: allocations.some(
            (item) => item.id === "emergency" && item.amount > 0,
          ),
          detail: "35% of surplus, capped at ₹10,000 a month.",
        },
        {
          label: "Top goal is in the plan",
          ok:
            topGoal === null ||
            allocations.some(
              (item) =>
                item.amount > 0 &&
                (item.id === "goal" ||
                  (item.id === "emergency" &&
                    topGoal.name.trim().toLowerCase() === "emergency fund")),
            ),
          detail: topGoal
            ? `${topGoal.name} — 45% of surplus.`
            : "No goals yet.",
        },
        {
          label: "Debt is covered",
          ok:
            debt <= 0 ||
            allocations.some((item) => item.id === "debt" && item.amount > 0),
          detail:
            debt > 0 ? `${formatINR(debt)} outstanding.` : "No debt recorded.",
        },
      ]
    : [];

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      title="Planning"
      subtitle="One monthly plan: your surplus, split across everything that matters — and nothing else."
    >
      {!profile && (
        <div className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink">
          <p className="text-sm text-fv-ink">
            Complete your financial profile to build your monthly plan.
          </p>
        </div>
      )}
      {profile && plan && (
        <>
          {/* Editorial bands (2 Dec 2026): §01 plan at a glance is
              the cream band — the ProofStrip card flattens onto it. */}
          <div className="fv-band fv-band--cream">
            <section
              id="planning-glance"
              data-fv-card="Plan at a glance"
              className="text-fv-ink"
              aria-label="Plan at a glance"
            >
              <ProofStrip
                items={[
                  { label: "Income", value: formatINR(plan.income) },
                  { label: "Expenses", value: formatINR(plan.expenses) },
                  { label: "Savings target", value: formatINR(plan.target) },
                  {
                    label: "Surplus",
                    value: formatINR(surplus),
                    sub: "what this month's plan splits",
                  },
                ]}
              />
              <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-fv-hairline pt-4">
                <MonthPills
                  months={pillMonths}
                  month={month}
                  onMonth={setMonth}
                  currentMonth={currentMonth}
                />
                <span className="text-xs text-fv-muted">
                  Plan for {monthLabel}
                </span>
                <button
                  type="button"
                  className="ml-auto inline-flex min-h-9 items-center rounded-full border border-fv-hairline px-3 text-xs font-semibold"
                  onClick={() => {
                    setAllocations(defaultAllocations);
                    setDirty(true);
                    setSaveState((current) =>
                      current === "saved" ? "idle" : current,
                    );
                  }}
                >
                  Refresh plan
                </button>
              </div>
            </section>
          </div>
          {/* Editorial bands (2 Dec 2026): §02 the plan detail grid
              is the sage band — the sections inside it keep their
              padding but lose their card chrome (the data-fv-card
              ones flatten automatically; the three without the marker
              are stripped in JSX). */}
          <div className="fv-band fv-band--sage">
            <div className="grid items-start gap-3 lg:grid-cols-2">
              <div className="grid gap-3">
                <section
                  id="planning-monthly"
                  data-fv-card="Your monthly plan"
                  className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
                  aria-label="Monthly plan"
                >
                  <PanelHeading icon="wallet" title="Your monthly plan" />
                  <p className="mt-2 text-sm text-fv-muted">
                    Monthly income {<Money value={plan.income} animate />} ·
                    expenses {<Money value={plan.expenses} animate />} · savings
                    target {<Money value={plan.target} animate />}
                  </p>
                  {/* Cashfree Phase C — the real wallet balance, so
                      the plan is weighed against money already set
                      aside (top-ups via Settings → Billing). */}
                  {walletBalance !== null && (
                    <p className="mt-2 text-sm text-fv-muted">
                      Wallet balance{" "}
                      <Money value={walletBalance / 100} animate /> — money
                      already set aside, usable for goals and bills.{" "}
                      <Link
                        className="font-semibold text-fv-ink underline underline-offset-2"
                        href="/settings#settings-billing"
                      >
                        Add money
                      </Link>
                    </p>
                  )}
                  <p className="mt-3 text-lg">
                    Surplus to plan with:{" "}
                    <strong className="font-mono">
                      {<Money value={surplus} animate />}
                    </strong>
                  </p>
                  <ul className="mt-4 space-y-4">
                    {allocations.map((item) => (
                      <li key={item.id}>
                        <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span>
                            {item.label}
                            <span className="ml-2 font-mono text-xs text-fv-muted">
                              {surplus > 0
                                ? `${Math.floor((item.amount / surplus) * 100)}%`
                                : "0%"}
                            </span>
                          </span>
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
                              className="fv-input w-32 text-right font-mono"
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
                            className="h-full rounded-full bg-fv-volt"
                            style={{
                              width: `${surplus > 0 ? Math.min(100, (item.amount / surplus) * 100) : 0}%`,
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div
                    className="mt-5 flex flex-wrap items-baseline justify-between gap-2 border-t border-fv-hairline pt-4"
                    aria-live="polite"
                  >
                    <p className="text-sm">
                      Planned:{" "}
                      <strong className="font-mono">
                        {<Money value={total} animate />}
                      </strong>{" "}
                      of{" "}
                      <strong className="font-mono">
                        {<Money value={surplus} animate />}
                      </strong>
                    </p>
                    {summary.balanced ? (
                      // Ink text with a green tick: green text on the sage
                      // card was 3.25:1 (axe); the tick is a graphic (3:1).
                      <p className="text-sm font-medium text-fv-ink">
                        <span aria-hidden="true" className="text-fv-gain">
                          ✓{" "}
                        </span>
                        Balanced — every rupee of surplus has a job.
                      </p>
                    ) : (
                      <p
                        role="alert"
                        className="text-sm font-medium text-fv-loss"
                      >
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
                      onClick={() => {
                        setAllocations((current) =>
                          rebalancePlan(surplus, current),
                        );
                        setDirty(true);
                        setSaveState((current) =>
                          current === "saved" ? "idle" : current,
                        );
                      }}
                      disabled={summary.balanced}
                    >
                      Balance to surplus
                    </button>
                    <Link className="dash-small-button" href="/readiness">
                      See how this moves your readiness
                    </Link>
                  </div>
                  {/* Monthly plan persistence (missing-functionality
                      audit, 4 Dec 2026): explicit Save with a visible
                      state — the user must see that the plan saved.
                      Guests never see it: guest plans are not stored. */}
                  {isGuest ? (
                    <p className="mt-3 text-xs text-fv-muted">
                      Guest demo — plans are not saved. Sign in to save your
                      monthly plan.
                    </p>
                  ) : (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className="dash-primary"
                        onClick={() => void savePlan()}
                        disabled={
                          saveState === "saving" || saveState === "loading"
                        }
                      >
                        {saveState === "saving"
                          ? "Saving…"
                          : saveState === "loading"
                            ? "Loading plan…"
                            : "Save plan"}
                      </button>
                      <p
                        role="status"
                        aria-live="polite"
                        className="text-sm text-fv-muted"
                      >
                        {saveState === "saved" && !dirty
                          ? `Saved ✓ — this plan loads again for ${monthLabel}.`
                          : saveState === "error"
                            ? `Could not save the plan: ${saveError}`
                            : dirty
                              ? "Unsaved changes — press Save plan."
                              : saveState === "loading"
                                ? "Loading your saved plan…"
                                : "This month's plan is saved when you press Save plan."}
                      </p>
                    </div>
                  )}
                  <p className="mt-3 text-xs text-fv-muted">
                    This plan is a planning view, not a transfer — no money
                    moves here. “Balance to surplus” puts the difference on
                    Investments.
                  </p>
                </section>

                <section
                  className="p-5 text-fv-ink"
                  aria-label="Your goals in the plan"
                >
                  <PanelHeading icon="pig" title="Goals in this plan" />
                  {goals.length === 0 ? (
                    <p className="mt-3 text-sm text-fv-muted">
                      No savings goals yet.{" "}
                      <Link className="text-fv-ink underline" href="/goals">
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
                            className="font-medium hover:text-fv-ink"
                            href={
                              goal.id
                                ? `/goals/${encodeURIComponent(goal.id)}`
                                : "/goals"
                            }
                          >
                            {goal.name}
                          </a>
                          <span className="font-mono text-xs text-fv-muted">
                            {
                              <Money
                                value={cents(goal.saved_amount ?? "0") / 100}
                              />
                            }{" "}
                            of {<Money value={Number(goal.target_amount)} />} ·
                            by{" "}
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
              </div>

              <div className="grid gap-3">
                <section
                  id="planning-review"
                  data-fv-card="Review your plan"
                  className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
                  aria-label="Review your plan"
                >
                  <PanelHeading icon="target" title="Review your plan" />
                  <ul className="mt-3 space-y-2">
                    {checks.map((check) => (
                      <li
                        key={check.label}
                        className="flex items-baseline justify-between gap-3 text-sm"
                      >
                        <span>
                          <span aria-hidden="true">
                            {check.ok ? "✓ " : "○ "}
                          </span>
                          {check.label}
                        </span>
                        <span className="text-xs text-fv-muted">
                          {check.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section
                  className="p-5 text-fv-ink"
                  aria-label="How we plan your month"
                >
                  <PanelHeading icon="bulb" title="How we plan your month" />
                  <p className="mt-3 text-sm leading-6 text-fv-muted">
                    The surplus splits four ways: 35% to the emergency fund
                    (capped at ₹10,000 a month), 45% to your top goal, 20% to
                    debt when there is any, and whatever is left to investments.
                    When your top goal is the emergency fund itself, the two
                    slices merge into one row — one goal, one row. Edit any
                    amount above and press Save plan: the plan is stored for
                    this month and loads again when you come back or switch
                    months.
                  </p>
                </section>

                <section
                  className="p-5 text-fv-ink"
                  aria-label="Tax and compliance, coming soon"
                >
                  <PanelHeading icon="file" title="Tax & Compliance" />
                  <p className="mt-3 inline-flex rounded-full border border-fv-hairline px-2 py-0.5 text-xs font-medium">
                    Coming soon — not built yet
                  </p>
                  <p className="mt-3 text-sm leading-6 text-fv-muted">
                    The Tax &amp; Compliance module is planned as a later phase.
                    When it ships it will cover: old vs new regime comparison, a
                    capital-gains summary from your recorded trades, and ELSS
                    tracking. There is nothing to fill in here yet — this
                    section lists the scope so you know what is coming.
                  </p>
                </section>
              </div>
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}
