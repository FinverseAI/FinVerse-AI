"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AuthUser } from "../../../auth/types";
import { cents, type FinancialGoal } from "../../../lib/profile";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { todayIst } from "../../../lib/market";
import { Money, formatINR } from "../../../lib/money";
import { PanelHeading } from "../../(module-one)/dashboard/ui";
import AppShell from "../../(module-one)/dashboard/app-shell";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";
import { notifyChanged } from "../../../lib/activity-sync";
import { idempotencyHeaders, useSubmitKey } from "../../../lib/idempotency.ts";
import {
  crossedMilestone,
  goalPace,
  nextMilestone,
} from "../../../lib/planning";
import { FvRing, FvVoltButton } from "../../../components/fv-money";
import { useAiChat } from "../../../components/global-ai-chat";
import { goalAskContext } from "../../../lib/ai";
import {
  fetchPaymentConfig,
  openCashfreeCheckout,
} from "../../../lib/cashfree-checkout";
import { MockCheckoutDialog } from "../../../components/mock-checkout";

type GoalContribution = {
  id: string;
  amount: number;
  date: string;
  note: string | null;
  /** Milestones this contribution crossed (25/50/75), if any. */
  milestonesCrossed?: number[];
};

type GoalMilestoneEvent = {
  milestone: number;
  crossed_at: string;
};

/**
 * Goal detail page (items 76–77): contributions history, pace vs
 * plan, skip-a-month impact, and a projected completion date that
 * updates with every contribution. Milestones get one quiet line,
 * once — never confetti, never a modal.
 */
export default function GoalView({
  user,
  goal,
  initialTheme = "light",
  mockPaymentsEnabled = false,
}: {
  user?: AuthUser;
  goal: FinancialGoal;
  initialTheme?: WorkspaceTheme;
  /** Mock (demo) gateway: in-app demo checkout instead of Cashfree. */
  mockPaymentsEnabled?: boolean;
}) {
  const [contributions, setContributions] = useState<GoalContribution[]>([]);
  const [milestones, setMilestones] = useState<GoalMilestoneEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(cents(goal.saved_amount ?? "0") / 100);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIst());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [deletingId, setDeletingId] = useState("");
  // Cashfree Phase C — how this contribution is funded: "record"
  // (the existing record-only entry), "wallet" (debit the FinVerse
  // wallet — real money moves), or "checkout" (pay now via Cashfree
  // UPI/card — the contribution lands when the webhook confirms it).
  const [fundSource, setFundSource] = useState<
    "record" | "wallet" | "checkout"
  >("record");
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  // B44 — one idempotency key per contribution intent: minted on the
  // first submit, reused if the user retries after a failure, reset
  // once the contribution lands.
  const contributionKey = useSubmitKey();
  const [mockAmountMinor, setMockAmountMinor] = useState<number | null>(null);

  const liveGoal: FinancialGoal = {
    ...goal,
    saved_amount: (Math.round(saved * 100) / 100).toFixed(2),
  };
  const pace = goalPace(liveGoal);
  const next = nextMilestone(liveGoal);
  const crossed = crossedMilestone(liveGoal);
  const milestoneKey =
    goal.id && crossed ? `finverse-milestone-seen-${goal.id}-${crossed}` : null;
  const [milestoneDismissed, setMilestoneDismissed] = useState(() => {
    if (!milestoneKey || typeof localStorage === "undefined") return false;
    try {
      return localStorage.getItem(milestoneKey) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let cancelled = false;
    activityRequest<GoalContribution[]>(
      `/api/goals/${encodeURIComponent(goal.id!)}/contributions`,
    )
      .then((data) => {
        if (!cancelled) setContributions(data);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(activityError(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    // Recorded milestone events (missing-functionality audit, 4 Dec
    // 2026): GET /api/goals/:id carries the GoalMilestoneEvent rows
    // the backend recorded when a contribution crossed 25/50/75%.
    // No backfill — a goal that crossed a tick before this shipped
    // shows no event for it.
    activityRequest<{ milestones?: GoalMilestoneEvent[] }>(
      `/api/goals/${encodeURIComponent(goal.id!)}`,
    )
      .then((data) => {
        if (!cancelled) setMilestones(data.milestones ?? []);
      })
      .catch(() => {
        // Milestones are additive: the page still works without them.
      });
    return () => {
      cancelled = true;
    };
    // `milestones` must NOT join the deps: this effect writes it, so
    // listing it would refetch on every fetch (verified: the rule
    // flags the response field name, not a real read).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal.id]);

  async function refreshMilestones() {
    try {
      const data = await activityRequest<{ milestones?: GoalMilestoneEvent[] }>(
        `/api/goals/${encodeURIComponent(goal.id!)}`,
      );
      setMilestones(data.milestones ?? []);
    } catch {
      // Milestones are additive: a failed refresh loses nothing.
    }
  }

  async function addContribution(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const value = Number(amount);
    if (!(value > 0)) {
      setSaveError("Enter an amount above ₹0.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      if (fundSource === "wallet" || fundSource === "checkout") {
        await addPaidContribution(value);
        return;
      }
      const created = await activityRequest<GoalContribution>(
        `/api/goals/${encodeURIComponent(goal.id!)}/contributions`,
        {
          method: "POST",
          headers: idempotencyHeaders(contributionKey.key()),
          body: JSON.stringify({
            amount: value,
            date,
            note: note.trim() || undefined,
          }),
        },
      );
      setContributions((current) => [created, ...current]);
      setSaved((current) => current + value);
      setNotice(
        created.milestonesCrossed?.length
          ? `Added ${formatINR(value)} to ${goal.name} — milestone reached: ${created.milestonesCrossed.join("%, ")}%.`
          : `Added ${formatINR(value)} to ${goal.name}.`,
      );
      setAmount("");
      setNote("");
      contributionKey.reset();
      notifyChanged(["goals", "dashboard"]);
      // A crossed milestone lands as a recorded event; re-read it so
      // the list below shows the date, not just the notice.
      if (created.milestonesCrossed?.length) void refreshMilestones();
    } catch (caught: unknown) {
      setSaveError(activityError(caught));
    } finally {
      setSaving(false);
    }
  }

  /**
   * Cashfree Phase C — a contribution paid with real money. Wallet:
   * the backend debits the wallet and records the contribution in
   * one transaction, so the list updates immediately. Checkout: the
   * Cashfree checkout opens; the contribution is recorded by the
   * webhook when the payment succeeds, and this page shows it when
   * the customer returns (?fund=done&order=… — see the return
   * effect below).
   */
  async function addPaidContribution(value: number) {
    const amountMinor = Math.round(value * 100);
    if (fundSource === "checkout" && mockPaymentsEnabled) {
      setMockAmountMinor(amountMinor);
      return;
    }
    const response = await activityRequest<{
      id?: string;
      amount?: number;
      date?: string;
      milestonesCrossed?: number[];
      paymentSessionId?: string;
      message?: string;
    }>(`/api/payments/goals/${encodeURIComponent(goal.id!)}/contribute`, {
      method: "POST",
      headers: idempotencyHeaders(contributionKey.key()),
      body: JSON.stringify({
        amountMinor,
        source: fundSource,
        returnPath: `/goals/${encodeURIComponent(goal.id!)}?fund=done`,
      }),
    });
    if (fundSource === "checkout") {
      if (!response.paymentSessionId) {
        throw new Error("Could not start the checkout. Please try again.");
      }
      const config = await fetchPaymentConfig();
      await openCashfreeCheckout(config.environment, response.paymentSessionId);
      return;
    }
    if (!response.id || typeof response.amount !== "number") {
      throw new Error("The wallet payment did not record. Please try again.");
    }
    const created: GoalContribution = {
      id: response.id,
      amount: response.amount,
      date: response.date ?? date,
      note: null,
      milestonesCrossed: response.milestonesCrossed,
    };
    setContributions((current) => [created, ...current]);
    setSaved((current) => current + value);
    setNotice(
      created.milestonesCrossed?.length
        ? `Paid ${formatINR(value)} from your wallet to ${goal.name} — milestone reached: ${created.milestonesCrossed.join("%, ")}%.`
        : `Paid ${formatINR(value)} from your wallet to ${goal.name}.`,
    );
    setAmount("");
    setNote("");
    contributionKey.reset();
    notifyChanged(["goals", "dashboard"]);
    if (created.milestonesCrossed?.length) void refreshMilestones();
  }

  /** Cashfree Phase C return: after a checkout, poll the order
   * until it settles, then refresh the contributions list. */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("fund") !== "done") return;
    const orderId = params.get("order");
    if (!orderId) return;
    let cancelled = false;
    let attempts = 0;
    const check = async () => {
      attempts += 1;
      try {
        const statusResponse = await activityRequest<{ status?: string }>(
          `/api/payments/${encodeURIComponent(orderId)}/status`,
        );
        if (cancelled) return;
        const status = statusResponse.status ?? "UNKNOWN";
        if (status === "PAID") {
          setNotice("Payment received — your contribution is recorded below.");
          try {
            const [fresh, freshGoal] = await Promise.all([
              activityRequest<GoalContribution[]>(
                `/api/goals/${encodeURIComponent(goal.id!)}/contributions`,
              ),
              activityRequest<FinancialGoal>(
                `/api/goals/${encodeURIComponent(goal.id!)}`,
              ),
            ]);
            if (!cancelled) {
              setContributions(fresh);
              setSaved(cents(freshGoal.saved_amount ?? "0") / 100);
            }
          } catch {
            // The notice already says the payment landed; the list
            // refreshes on the next visit.
          }
          notifyChanged(["goals", "dashboard"]);
          return;
        }
        if (status === "FAILED" || status === "EXPIRED") {
          setNotice(
            "The payment did not go through — nothing was charged and no contribution was recorded.",
          );
          return;
        }
        if (attempts < 10) window.setTimeout(check, 2000);
      } catch {
        if (!cancelled && attempts < 10) window.setTimeout(check, 2000);
      }
    };
    // Deferred past the commit: setting the notice directly here
    // makes the effect set state synchronously (cascading render).
    const noticeTimer = window.setTimeout(() => {
      if (!cancelled) setNotice("Checking your payment with Cashfree…");
    }, 0);
    check();
    // Strip the return trigger so a refresh does not re-poll.
    const next = new URLSearchParams(window.location.search);
    next.delete("fund");
    next.delete("order");
    const query = next.toString();
    window.history.replaceState(
      null,
      "",
      query ? `${window.location.pathname}?${query}` : window.location.pathname,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(noticeTimer);
    };
  }, [goal.id]);

  async function removeContribution(contribution: GoalContribution) {
    if (deletingId) return;
    setDeletingId(contribution.id);
    setSaveError("");
    try {
      await activityRequest(
        `/api/goals/${encodeURIComponent(goal.id!)}/contributions/${encodeURIComponent(contribution.id)}`,
        { method: "DELETE" },
      );
      setContributions((current) =>
        current.filter((item) => item.id !== contribution.id),
      );
      setSaved((current) => Math.max(0, current - contribution.amount));
      setNotice("Contribution removed.");
      notifyChanged(["goals", "dashboard"]);
    } catch (caught: unknown) {
      setSaveError(activityError(caught));
    } finally {
      setDeletingId("");
    }
  }

  const deadlineLabel = new Date(
    `${goal.target_date}T12:00:00`,
  ).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const projectedLabel = pace.projectedDate
    ? new Date(`${pace.projectedDate}T12:00:00`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;
  const skipLabel = pace.skipOneMonthDate
    ? new Date(`${pace.skipOneMonthDate}T12:00:00`).toLocaleDateString(
        "en-IN",
        { day: "numeric", month: "long", year: "numeric" },
      )
    : null;

  const { openChat } = useAiChat();

  function askAboutGoal() {
    // A4 restore (2 Dec 2026): the old per-goal button's wording, now
    // through the global chat — dispatch the goal's own figures as
    // context, then open the sidebar with the question pre-filled.
    // The sidebar only pre-fills; nothing is auto-sent.
    if (pace.remaining <= 0) return;
    window.dispatchEvent(
      new CustomEvent("finverse:ask-context", {
        detail: goalAskContext({
          name: goal.name,
          saved: formatINR(saved),
          target: formatINR(Number(goal.target_amount)),
          remaining: formatINR(pace.remaining),
          deadline: deadlineLabel,
        }),
      }),
    );
    openChat();
  }

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      title={goal.name}
      subtitle={`${goal.priority} priority · target ${formatINR(Number(goal.target_amount))} by ${deadlineLabel}`}
      action={
        <Link
          className="inline-flex h-9 items-center rounded-full border border-fv-hairline px-3 text-sm font-semibold text-fv-ink"
          href="/goals"
        >
          All goals
        </Link>
      }
    >
      {/* Editorial bands (2 Dec 2026): the hero is the FOREST band,
          not cream — its eyebrow, figures and ring text are hardcoded
          #f4f6f1 / #a8b5a0, which only read on forest (13.48:1 /
          6.83:1); on cream the hero would have to stay a boxed dark
          panel. The hero's own forest background and rounding go, the
          band is the surface now. */}
      <div className="fv-band fv-band--forest">
        <section
          className="text-[#f4f6f1]"
          aria-label={`${goal.name} overview`}
        >
          <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-[#a8b5a0] uppercase">
            Goal · {goal.name}
          </p>
          {/* Hierarchy pass (3 Dec 2026): the hero used to repeat the
              goal name here as a second 56px display heading, directly
              under the AppShell page title (same name, same size) —
              two identical titles stacked. The name is the page title
              (AppShell h1) and already appears in the eyebrow above;
              the duplicate h2 is removed so the band opens on the ring
              and the stats. */}
          <div className="mt-6 flex flex-wrap items-center gap-6">
            <FvRing
              value={pace.percent}
              size={148}
              label={`${goal.name}: ${Math.floor(pace.percent)}% funded`}
            >
              <span className="text-center">
                <span className="block font-fv-serif text-4xl font-bold leading-none tabular-nums">
                  {Math.floor(pace.percent)}%
                </span>
                <span className="mt-1 block text-[11px] text-[#a8b5a0]">
                  funded
                </span>
              </span>
            </FvRing>
            {/* Phase 6: the stat grid takes its own row below the ring on
              narrow screens (basis-full) — beside the 148px ring its
              two columns are ~61px wide at 390px and the 24px serif
              amounts ("₹3,00,000") overflow their cells, overlap and
              push the page 8px wide. From sm up it sits beside the
              ring, four across, as before. */}
            <dl className="grid min-w-0 flex-1 basis-full grid-cols-2 gap-x-6 gap-y-4 sm:basis-0 sm:grid-cols-4">
              {[
                { label: "Target", value: formatINR(pace.target) },
                { label: "Saved", value: formatINR(pace.saved) },
                {
                  label: "Pace",
                  value:
                    pace.remaining > 0
                      ? `${formatINR(pace.monthlyPace)} / mo`
                      : "Reached",
                },
                { label: "Priority", value: goal.priority },
              ].map((item) => (
                <div key={item.label}>
                  <dt className="font-mono text-[11px] tracking-[0.16em] text-[#a8b5a0] uppercase">
                    {item.label}
                  </dt>
                  <dd className="mt-1.5 font-fv-serif text-2xl leading-none tabular-nums">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <p className="mt-6 text-sm leading-5 text-[#a8b5a0]">
            {<Money value={pace.remaining} />} to go · target {deadlineLabel}
            {projectedLabel ? ` · on this pace, done by ${projectedLabel}` : ""}
            . This money is reserved for {goal.name} — it is not spendable
            balance.
          </p>
          {pace.remaining > 0 && (
            <FvVoltButton type="button" onClick={askAboutGoal} className="mt-4">
              Ask AI about this goal
            </FvVoltButton>
          )}
        </section>
      </div>

      {/* Editorial bands (2 Dec 2026): §02 progress + contributions
          is the sage band — the milestone line flattens onto it, and
          the two sections inside the grid keep their padding but lose
          their card chrome. */}
      <div className="fv-band fv-band--sage">
        {crossed !== null && milestoneKey && !milestoneDismissed && (
          <p className="flex flex-wrap items-center gap-2 py-2 text-sm text-fv-ink">
            <span aria-hidden="true">✓</span>
            <span>
              {goal.name} hit {crossed}% — {<Money value={saved} />} of{" "}
              {<Money value={Number(goal.target_amount)} />}.
            </span>
            <button
              type="button"
              className="dash-small-button"
              onClick={() => {
                try {
                  localStorage.setItem(milestoneKey, "1");
                } catch {
                  // Ignore storage failures.
                }
                setMilestoneDismissed(true);
              }}
            >
              Dismiss
            </button>
          </p>
        )}
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <section className="p-5 text-fv-ink" aria-label="Goal progress">
            <PanelHeading icon="pig" title="Progress" />
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-fv-muted">Pace vs plan</dt>
                <dd>
                  {pace.remaining <= 0
                    ? "Goal reached — ahead of the plan"
                    : pace.verdict === "ahead" && pace.paceGap > 0
                      ? `Ahead by ${formatINR(pace.paceGap)} of the straight-line plan`
                      : pace.verdict === "behind" && pace.paceGap < 0
                        ? `Behind by ${formatINR(-pace.paceGap)} of the straight-line plan`
                        : pace.verdict === "behind"
                          ? `Behind by ${formatINR(pace.paceGap)} — the target date has passed`
                          : `On track — ${formatINR(pace.monthlyPace)} a month reaches it on time`}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-fv-muted">Projected completion</dt>
                <dd>{projectedLabel ?? "Add savings to project a date"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-fv-muted">If you skip a month</dt>
                <dd>
                  {skipLabel && projectedLabel && skipLabel !== projectedLabel
                    ? `Done by ${skipLabel} instead of ${projectedLabel}`
                    : "No change — the goal is already funded, or no pace is set yet"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-fv-muted">Next milestone</dt>
                <dd>
                  {next
                    ? `${next.percent}% at ${formatINR(next.amount)}`
                    : "All milestones reached"}
                </dd>
              </div>
            </dl>
            {/* Recorded milestones (missing-functionality audit, 4 Dec
                2026): one line per GoalMilestoneEvent the backend
                recorded when a contribution crossed 25/50/75%. In-app
                only — no email or push. */}
            {milestones.length > 0 && (
              <div className="mt-4 border-t border-fv-hairline pt-4">
                <h3 className="text-sm font-medium">Milestones reached</h3>
                <ul className="mt-2 space-y-1 text-sm text-fv-muted">
                  {milestones.map((event) => (
                    <li key={event.milestone}>
                      Milestone reached — {event.milestone}% on{" "}
                      {new Date(event.crossed_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <form
              className="mt-5 space-y-3 border-t border-fv-hairline pt-4"
              onSubmit={addContribution}
            >
              <h3 className="text-xl font-medium">Add savings</h3>
              <div className="flex flex-wrap gap-3">
                <label className="text-sm text-fv-muted">
                  Amount (₹)
                  <input
                    className="fv-input mt-1 block w-32 font-mono"
                    type="number"
                    min={0.01}
                    step={0.01}
                    required
                    value={amount}
                    onChange={(event) => {
                      // B44 — editing the form after a failed save starts
                      // a new intent, so the old key must not be reused.
                      contributionKey.reset();
                      setAmount(event.target.value);
                    }}
                    placeholder="0.00"
                  />
                </label>
                <label className="text-sm text-fv-muted">
                  Date
                  <input
                    className="fv-input mt-1 block"
                    type="date"
                    required
                    value={date}
                    onChange={(event) => {
                      contributionKey.reset();
                      setDate(event.target.value);
                    }}
                  />
                </label>
                <label className="text-sm text-fv-muted">
                  Note (optional)
                  <input
                    className="fv-input mt-1 block w-48"
                    value={note}
                    maxLength={140}
                    onChange={(event) => {
                      contributionKey.reset();
                      setNote(event.target.value);
                    }}
                    placeholder="e.g. Salary day"
                  />
                </label>
              </div>
              {/* Cashfree Phase C — how this contribution is funded.
                  "Record" is the existing record-only entry; "Wallet"
                  debits the FinVerse wallet; "Pay now" opens the
                  Cashfree checkout and the contribution lands when
                  the payment succeeds. */}
              <fieldset>
                <legend className="text-sm text-fv-muted">
                  How to fund it
                </legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(
                    [
                      ["record", "Record only"],
                      ["wallet", "Pay from wallet"],
                      [
                        "checkout",
                        mockPaymentsEnabled
                          ? "Pay now (Demo)"
                          : "Pay now (UPI / card)",
                      ],
                    ] as const
                  ).map(([value, label]) => (
                    <label
                      key={value}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-fv-hairline px-3 py-1.5 text-sm font-semibold"
                    >
                      <input
                        type="radio"
                        name="fund-source"
                        value={value}
                        checked={fundSource === value}
                        onChange={() => {
                          setFundSource(value);
                          contributionKey.reset();
                          if (value === "wallet" && walletBalance === null) {
                            fetch("/api/payments/wallet", {
                              cache: "no-store",
                            })
                              .then((response) => response.json())
                              .then((data: { balanceMinor?: number }) => {
                                if (typeof data.balanceMinor === "number") {
                                  setWalletBalance(data.balanceMinor);
                                }
                              })
                              .catch(() => {
                                // The wallet balance is a nicety; the
                                // backend still checks it on submit.
                              });
                          }
                        }}
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {fundSource === "wallet" && walletBalance !== null && (
                  <p className="mt-2 text-sm text-fv-muted">
                    Wallet balance: {formatINR(walletBalance / 100)}
                  </p>
                )}
                {fundSource === "checkout" && (
                  <p className="mt-2 text-sm text-fv-muted">
                    {mockPaymentsEnabled
                      ? "Demo checkout — no real money moves, and the contribution is recorded in your goal immediately."
                      : "You will pay via Cashfree and return here — the contribution is recorded only after the payment succeeds."}
                  </p>
                )}
              </fieldset>
              {saveError && (
                <p role="alert" className="text-sm leading-6 text-fv-loss">
                  {saveError}
                </p>
              )}
              {notice && (
                <p role="status" className="text-sm leading-6 text-fv-muted">
                  {notice}
                </p>
              )}
              <div className="flex gap-2">
                <FvVoltButton type="submit" disabled={saving}>
                  {saving
                    ? "Saving…"
                    : fundSource === "checkout"
                      ? "Pay & add savings"
                      : fundSource === "wallet"
                        ? "Pay from wallet"
                        : "Add savings"}
                </FvVoltButton>
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center rounded-full border border-fv-hairline px-5 text-sm font-semibold"
                  onClick={() => {
                    setAmount("");
                    setNote("");
                  }}
                >
                  Clear
                </button>
              </div>
            </form>
          </section>

          <section
            className="p-5 text-fv-ink"
            aria-label="Contribution history"
            aria-busy={loading}
          >
            <PanelHeading icon="file" title="Contributions" />
            {loading ? (
              <p role="status" className="mt-3 text-sm text-fv-muted">
                Loading contributions…
              </p>
            ) : error ? (
              <p role="alert" className="mt-3 text-sm text-fv-loss">
                {error}
              </p>
            ) : contributions.length === 0 ? (
              <p className="mt-3 text-sm text-fv-muted">
                No savings added yet — use the form to add your first
                contribution.
              </p>
            ) : (
              <table className="mt-3 w-full text-left text-sm">
                <caption className="sr-only">
                  Contributions to {goal.name}
                </caption>
                <thead className="text-xs text-fv-muted uppercase">
                  <tr className="border-b border-fv-hairline">
                    <th scope="col" className="py-2 font-normal">
                      Amount
                    </th>
                    <th scope="col" className="py-2 font-normal">
                      Date · note
                    </th>
                    <th scope="col" className="py-2 text-right font-normal">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {contributions.map((contribution) => (
                    <tr
                      key={contribution.id}
                      className="border-b border-fv-hairline/60"
                    >
                      <td className="py-3 font-mono text-sm font-semibold tabular-nums">
                        {<Money value={contribution.amount} />}
                      </td>
                      <td className="py-3 text-fv-muted">
                        {new Date(
                          `${contribution.date}T12:00:00`,
                        ).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                        {contribution.note ? ` · ${contribution.note}` : ""}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          className="dash-small-button"
                          disabled={!!deletingId}
                          onClick={() => removeContribution(contribution)}
                          aria-label={`Remove contribution of ${formatINR(contribution.amount)}`}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
      {mockAmountMinor !== null && (
        <MockCheckoutDialog
          title={`Add to ${goal.name}`}
          description="Demo goal contribution"
          amountMinor={mockAmountMinor}
          endpoint={`/api/payments/mock/goals/${encodeURIComponent(goal.id!)}/contribute`}
          body={{ source: "checkout" }}
          successMessage="Your contribution is recorded in this goal — it shows on web and phone through your account."
          onClose={() => setMockAmountMinor(null)}
          onSuccess={() => {
            setNotice(
              `Demo payment received — contribution recorded in ${goal.name}.`,
            );
            setAmount("");
            setNote("");
            contributionKey.reset();
            notifyChanged(["goals", "dashboard"]);
            void (async () => {
              try {
                const [fresh, freshGoal] = await Promise.all([
                  activityRequest<GoalContribution[]>(
                    `/api/goals/${encodeURIComponent(goal.id!)}/contributions`,
                  ),
                  activityRequest<FinancialGoal>(
                    `/api/goals/${encodeURIComponent(goal.id!)}`,
                  ),
                ]);
                setContributions(fresh);
                setSaved(cents(freshGoal.saved_amount ?? "0") / 100);
              } catch {
                // The notice already says it landed; list refreshes
                // on the next visit.
              }
            })();
          }}
        />
      )}
    </AppShell>
  );
}
