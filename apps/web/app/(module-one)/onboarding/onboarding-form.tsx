"use client";

/**
 * Onboarding wizard (Phase 2, plan v1.0 §5): three steps in a
 * scrolling deck with the same progress rail as the landing tour
 * — (1) Your money (name, payday, income, fixed expenses, investing),
 * (2) Your month (top 3 budget categories, linked to Planning),
 * (3) Your first goal (one goal + up to 3 watchlist stocks). Every
 * step is skippable; progress is saved to localStorage after each step
 * (and on every change) so closing mid-way resumes at the same step.
 * After the last step, an outcome screen shows the computed first-month
 * plan instead of a silent redirect. The one goal stays because the
 * profile API requires at least one goal to complete onboarding.
 * The data model and save behaviour are unchanged — presentation and
 * flow only.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  cents,
  fetchProfile,
  ProfileApiError,
  type FinancialGoal,
  type ProfileInput,
} from "../../../lib/profile";
import {
  allocateBudget,
  budgetCategories,
  budgetPlan,
  goalNameLimit,
  paydayOptions,
  validBudgetSplit,
  validGoalDate,
} from "../../../lib/onboarding";
import { todayIst, type OverviewResponse } from "../../../lib/market";
import { Icon, ProgressBar, type IconName } from "../dashboard/ui";
import { Money } from "../../../lib/money";

const DRAFT_KEY = "finverse-onboarding-draft";

const steps: {
  label: string;
  title: string;
  description: string;
  icon: IconName;
}[] = [
  {
    label: "Your money",
    title: "Your money",
    description:
      "Your name, payday and monthly income — the facts your plan starts from.",
    icon: "wallet",
  },
  {
    label: "Your month",
    title: "Your month",
    description:
      "Choose the three categories that matter most and give each a share. The shares must add up to exactly 100%.",
    icon: "pie",
  },
  {
    label: "Your first goal",
    title: "Your first goal",
    description:
      "Name one goal to save toward, and pick up to three stocks to watch.",
    icon: "target",
  },
];

type Draft = {
  step: number;
  name: string;
  income: string;
  fixedExpenses: string;
  payday: number;
  investing: string;
  split: Record<string, number>;
  goals: (FinancialGoal & { key: string })[];
  watchlist: string[];
};

const blankSplit = () =>
  Object.fromEntries(budgetCategories.map(({ id }) => [id, 0]));

function loadDraft(initialName: string): Draft | null {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(DRAFT_KEY) ?? "null",
    );
    if (parsed && typeof parsed === "object") {
      const draft = parsed as Partial<Draft>;
      return {
        step: typeof draft.step === "number" ? draft.step : 0,
        name: typeof draft.name === "string" ? draft.name : initialName,
        income: typeof draft.income === "string" ? draft.income : "",
        fixedExpenses:
          typeof draft.fixedExpenses === "string" ? draft.fixedExpenses : "",
        payday:
          typeof draft.payday === "number" &&
          paydayOptions.includes(draft.payday)
            ? draft.payday
            : 1,
        investing: typeof draft.investing === "string" ? draft.investing : "",
        split:
          draft.split && typeof draft.split === "object"
            ? draft.split
            : blankSplit(),
        goals: Array.isArray(draft.goals) ? draft.goals : [],
        watchlist: Array.isArray(draft.watchlist) ? draft.watchlist : [],
      };
    }
  } catch {
    // Corrupt draft: start fresh.
  }
  return null;
}

const validMoney = (value: string) =>
  /^\d{1,10}(\.\d{1,2})?$/.test(value) && cents(value) > 0;
const validAmount = (value: string) =>
  /^\d{1,10}(\.\d{1,2})?$/.test(value) && cents(value) >= 0;

function newGoal(): FinancialGoal & { key: string } {
  const date = new Date();
  date.setFullYear(date.getFullYear() + 1);
  return {
    key: crypto.randomUUID(),
    name: "",
    target_amount: "",
    target_date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
    priority: "medium",
  };
}

const TOP3_DEFAULTS = ["rent", "groceries", "investments"];

export default function OnboardingForm({
  initialName = "",
}: {
  initialName?: string;
}) {
  const router = useRouter();
  // Resume: restore the saved draft once, via lazy initialisers (no
  // setState-in-effect). Server renders start from defaults.
  const [savedDraft] = useState<Draft | null>(() =>
    typeof window === "undefined" ? null : loadDraft(initialName),
  );
  const [step, setStep] = useState(() =>
    savedDraft ? Math.min(savedDraft.step, 2) : 0,
  );
  const [name, setName] = useState(savedDraft?.name ?? initialName);
  const [income, setIncome] = useState(savedDraft?.income ?? "");
  const [fixedExpenses, setFixedExpenses] = useState(
    savedDraft?.fixedExpenses ?? "",
  );
  const [payday, setPayday] = useState(savedDraft?.payday ?? 1);
  const [investing, setInvesting] = useState(savedDraft?.investing ?? "");
  const [split, setSplit] = useState<Record<string, number>>(
    savedDraft?.split ?? blankSplit(),
  );
  const [top3, setTop3] = useState<string[]>(() => {
    const picked = savedDraft
      ? budgetCategories
          .filter(({ id }) => (savedDraft.split[id] ?? 0) > 0)
          .map(({ id }) => id)
      : [];
    return picked.length ? picked.slice(0, 3) : TOP3_DEFAULTS;
  });
  const [goals, setGoals] = useState<ReturnType<typeof newGoal>[]>(
    savedDraft?.goals ?? [],
  );
  const [watchlist, setWatchlist] = useState<string[]>(
    savedDraft?.watchlist ?? [],
  );
  const [watchlistOptions, setWatchlistOptions] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [failureStatus, setFailureStatus] = useState(0);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{
    income: number;
    fixed: number;
    savings: number;
    budgetRows: { label: string; amount: number }[];
    watchlist: string[];
    goals: { name: string; target: number }[];
  } | null>(null);
  const deckRef = useRef<HTMLFormElement>(null);
  const sectionRefs = useRef<(HTMLElement | null)[]>([]);
  const headingRefs = useRef<(HTMLHeadingElement | null)[]>([]);

  // Scroll-snapped deck: scrolling the deck updates the active step
  // in the rail, the same way the landing tour deck does.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const index = Number(
              (entry.target as HTMLElement).dataset.stepIndex,
            );
            if (Number.isFinite(index)) setStep(index);
          }
        }
      },
      { root: deckRef.current, threshold: 0.55 },
    );
    for (const el of sectionRefs.current) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const submitting = useRef(false);
  const validSplit = validBudgetSplit(split);
  const [nextDay] = useState(() => todayIst(new Date(Date.now() + 86_400_000)));
  const normalizedIncome = income.replace(/,/g, "");
  const normalizedFixed = fixedExpenses.replace(/,/g, "");

  // Save progress after every change: localStorage first, then the
  // per-step onboarding API (debounced so keystrokes coalesce into one
  // save). A failed save is silent — the local draft still resumes.
  useEffect(() => {
    try {
      window.localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          step,
          name,
          income,
          fixedExpenses,
          payday,
          investing,
          split,
          goals,
          watchlist,
        } satisfies Draft),
      );
    } catch {
      // Non-fatal.
    }
    const timer = setTimeout(() => {
      void fetch("/api/onboarding/step", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step,
          data: {
            name,
            income,
            fixedExpenses,
            payday,
            investing,
            split,
            goals,
            watchlist,
          },
        }),
      }).catch(() => {
        // Non-fatal: the local draft still resumes.
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [
    step,
    name,
    income,
    fixedExpenses,
    payday,
    investing,
    split,
    goals,
    watchlist,
  ]);

  // Watchlist options: the symbols the overview API already serves.
  useEffect(() => {
    if (step !== 2 || watchlistOptions.length) return;
    fetch("/api/market/overview", {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: OverviewResponse | null) => {
        if (!data) return;
        const symbols = new Set<string>();
        data.watchlist.forEach((item) => symbols.add(item.symbol));
        data.indices.forEach((quote) => symbols.add(quote.symbol));
        setWatchlistOptions([...symbols].slice(0, 12));
      })
      .catch(() => {
        // Watchlist stays optional; the step still works without options.
      });
  }, [step, watchlistOptions.length]);

  function move(next: number) {
    setStep(next);
    setErrors({});
    setMessage("");
    requestAnimationFrame(() => {
      // Phase 6: reduced motion takes the instant jump, not the
      // smooth deck scroll (an explicit behavior overrides the
      // global scroll-behavior override).
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      sectionRefs.current[next]?.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "start",
      });
      headingRefs.current[next]?.focus();
    });
  }
  function skip() {
    if (step < 2) move(step + 1);
  }
  /** Validate the current step, then move on — the per-section Continue. */
  function continueTo(next: number) {
    const nextErrors = validate(step);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    move(next);
  }
  function clear(key: string) {
    setErrors((current) => ({ ...current, [key]: "" }));
  }
  function errorFor(key: string) {
    return errors[key] ? (
      <p
        id={`error-${key}`}
        role="alert"
        className="mt-2 text-xs text-dash-red"
      >
        {errors[key]}
      </p>
    ) : null;
  }
  function fieldA11y(key: string) {
    return {
      "aria-invalid": Boolean(errors[key]),
      "aria-describedby": errors[key] ? `error-${key}` : undefined,
    };
  }
  function validate(index: number) {
    const result: Record<string, string> = {};
    if (index === 0) {
      if (!name.trim() || name.trim().length > 80)
        result.display_name =
          "Please enter your name to continue (up to 80 characters).";
      if (!paydayOptions.includes(payday))
        result.payday = "Choose a payday between 1 and 31.";
      if (!validMoney(normalizedIncome))
        result.monthly_income =
          "Enter an income greater than ₹0, up to ₹9,999,999,999.99, with at most two decimal places.";
      if (normalizedFixed !== "" && !validAmount(normalizedFixed))
        result.fixed_expenses =
          "Enter fixed expenses as an amount of ₹0 or more, with at most two decimal places.";
      if (!investing)
        result.already_investing = "Choose whether you already invest.";
    }
    if (index === 1 && !validSplit)
      result.budget_split =
        "Enter whole percentages from 0 to 100 that add up to 100%.";
    if (index === 2) {
      if (!goals.length || goals.length > 50)
        result.goals = "Add at least one goal to finish setting up (up to 50).";
      goals.forEach((goal, i) => {
        if (!goal.name.trim() || goal.name.trim().length > goalNameLimit)
          result[`goals.${i}.name`] =
            `Every goal needs a name of up to ${goalNameLimit} characters.`;
        if (!validMoney(goal.target_amount.replace(/,/g, "")))
          result[`goals.${i}.target_amount`] =
            "Enter a target greater than ₹0, with at most two decimal places.";
        if (!validGoalDate(goal.target_date, nextDay))
          result[`goals.${i}.target_date`] = "Choose a future deadline.";
      });
    }
    return result;
  }

  function setTop3Percent(index: number, percent: number) {
    const next = { ...split };
    top3.forEach((id) => {
      if (!(id in next)) next[id] = 0;
    });
    const id = top3[index]!;
    next[id] = Number.isFinite(percent)
      ? Math.max(0, Math.min(100, Math.trunc(percent)))
      : 0;
    budgetCategories.forEach(({ id: cat }) => {
      if (!top3.includes(cat)) next[cat] = 0;
    });
    setSplit(next);
    clear("budget_split");
  }

  async function submit() {
    if (submitting.current) return;
    for (const index of [0, 1, 2]) {
      const nextErrors = validate(index);
      if (Object.keys(nextErrors).length) {
        move(index);
        setErrors(nextErrors);
        setMessage(
          "Step " + (index + 1) + " still needs an answer before finishing.",
        );
        return;
      }
    }
    submitting.current = true;
    setSaving(true);
    setMessage("");
    const plan = budgetPlan(normalizedIncome, split);
    const amounts = allocateBudget(normalizedIncome, split);
    const savings = (amounts.investments ?? 0) / 100;
    // The backend recomputes fixed/variable expenses from the budget
    // split and ignores submitted values, so the payload — and the
    // outcome screen below, which reads `fixed` — must use the
    // split-derived figures from `plan`, not the separately entered
    // fixed total, or the shown plan disagrees with what is stored.
    const fixed = Number(plan.fixed_expenses);
    const payload: ProfileInput = {
      display_name: name.trim(),
      payday,
      ...plan,
      employment_type: null,
      monthly_income: normalizedIncome,
      other_monthly_income: null,
      existing_debt_total: null,
      current_savings: null,
      monthly_savings_target: savings.toFixed(2),
      investment_experience: null,
      risk_tolerance: null,
      already_investing: investing === "yes",
      invested_amount: null,
      emergency_fund_months: null,
      goals: goals.map((goal) => ({
        name: goal.name.trim(),
        target_amount: goal.target_amount.replace(/,/g, ""),
        target_date: goal.target_date,
        priority: goal.priority,
      })),
    };
    try {
      await fetchProfile("POST", payload);
      // Save the picked stocks to the watchlist (best effort — a failure
      // here must never block finishing setup).
      await Promise.all(
        watchlist.map((symbol) =>
          fetch("/api/watchlist", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ symbol }),
          }).catch(() => undefined),
        ),
      );
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // Non-fatal.
      }
      setDone({
        income: Number(normalizedIncome),
        fixed,
        savings,
        budgetRows: top3
          .filter((id) => (split[id] ?? 0) > 0)
          .map((id) => ({
            label: budgetCategories.find((cat) => cat.id === id)?.label ?? id,
            amount: (amounts[id] ?? 0) / 100,
          })),
        watchlist,
        goals: goals.map((goal) => ({
          name: goal.name.trim(),
          target: Number(goal.target_amount.replace(/,/g, "")),
        })),
      });
    } catch (error) {
      if (error instanceof ProfileApiError) {
        setFailureStatus(error.status);
        const key = Object.keys(error.fields)[0];
        if (key) {
          move(
            [
              "display_name",
              "payday",
              "monthly_income",
              "fixed_expenses",
              "already_investing",
            ].includes(key)
              ? 0
              : key === "budget_split"
                ? 1
                : 2,
          );
          setErrors(error.fields);
        }
        setMessage(
          error.status === 401
            ? "Your session has expired. Log in again in another tab, then retry; your answers will remain here."
            : error.status === 409
              ? "Your setup is already saved. Open the dashboard to continue."
              : error.message,
        );
      } else {
        setFailureStatus(0);
        setMessage(
          "Couldn't finish setup. Your answers are still here; please try again.",
        );
      }
      submitting.current = false;
      setSaving(false);
    }
  }

  if (done) {
    return (
      <div className="onboarding-layout">
        <section
          id="onboarding-complete"
          data-fv-card="Setup complete"
          className="dash-panel dash-highlight onboarding-card onboarding-workspace"
          aria-labelledby="outcome-heading"
        >
          <p className="dash-eyebrow text-dash-accent">Setup complete</p>
          <h2
            id="outcome-heading"
            className="mt-3 text-title leading-tight font-medium tracking-tight"
          >
            Your setup is ready.
          </h2>
          <p className="mt-3 text-sm leading-6 text-dash-muted">
            Here is your first-month plan, computed from the answers you just
            gave. Your readiness score is on the dashboard.
          </p>
          <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
            <div className="surface-inset border p-4">
              <dt className="text-dash-muted">Monthly income</dt>
              <dd className="fv-money mt-1 text-lg font-semibold">
                <Money value={done.income} />
              </dd>
            </div>
            <div className="surface-inset border p-4">
              <dt className="text-dash-muted">Fixed expenses</dt>
              <dd className="fv-money mt-1 text-lg font-semibold">
                <Money value={done.fixed} />
              </dd>
            </div>
            <div className="surface-inset border p-4">
              <dt className="text-dash-muted">Monthly savings target</dt>
              <dd className="fv-money mt-1 text-lg font-semibold">
                <Money value={done.savings} />
              </dd>
            </div>
          </dl>
          <h3 className="fv-section-title mt-6">Your first budget</h3>
          <ul className="mt-3 grid gap-2 text-sm">
            {done.budgetRows.map((row) => (
              <li
                key={row.label}
                className="flex items-center justify-between border-b border-dash-border pb-2"
              >
                <span>{row.label}</span>
                <span className="fv-money font-medium">
                  <Money value={row.amount} />
                </span>
              </li>
            ))}
          </ul>
          <h3 className="fv-section-title mt-6">Your first watchlist</h3>
          <p className="mt-2 text-sm text-dash-muted">
            {done.watchlist.length
              ? done.watchlist.join(" · ")
              : "No stocks picked — add some from the market page."}
          </p>
          <h3 className="fv-section-title mt-6">Your first goal</h3>
          <ul className="mt-2 grid gap-2 text-sm">
            {done.goals.map((goal) => (
              <li
                key={goal.name}
                className="flex items-center justify-between border-b border-dash-border pb-2"
              >
                <span>{goal.name}</span>
                <span className="fv-money font-medium">
                  <Money value={goal.target} />
                </span>
              </li>
            ))}
          </ul>
          <div className="onboarding-actions">
            <span className="text-xs text-dash-muted">
              You can change any of this from the dashboard.
            </span>
            <button
              type="button"
              className="dash-primary min-h-12 min-w-40 gap-3"
              onClick={() => {
                router.replace("/dashboard");
                router.refresh();
              }}
            >
              Open your dashboard
              <Icon name="right" />
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="onboarding-layout">
      <aside className="onboarding-guide">
        <Link
          href="/"
          className="inline-flex items-center gap-3 text-lg font-semibold tracking-tight"
        >
          <span className="onboarding-brand">
            <Icon name="chart" className="size-5" />
          </span>
          FinVerse<span className="text-dash-accent">.</span>
        </Link>
        <div className="mt-10 hidden lg:block">
          <p className="dash-eyebrow text-dash-accent">
            A little clarity goes a long way
          </p>
          <h1 className="mt-4 text-4xl leading-tight font-medium tracking-tight">
            Your money.
            <br />
            Your plans.
            <br />
            <span className="text-dash-accent">Your next chapter.</span>
          </h1>
          <p className="mt-5 max-w-xs text-sm leading-6 text-dash-muted">
            Three small steps to a financial picture that feels like you.
          </p>
        </div>
        <ol className="onboarding-step-list" aria-label="Setup steps">
          {steps.map((item, index) => (
            <li
              key={item.label}
              aria-current={index === step ? "step" : undefined}
              data-complete={index < step}
            >
              <button
                type="button"
                className="onboarding-step-link"
                onClick={() => move(index)}
                aria-label={`Go to step ${index + 1}: ${item.label}`}
              >
                <span className="onboarding-step-number">
                  {index < step ? "✓" : String(index + 1).padStart(2, "0")}
                </span>
                <span>
                  <span className="block text-sm font-medium">
                    {item.label}
                  </span>
                  <span className="hidden text-xs text-dash-muted lg:block">
                    {index < step
                      ? "Ready"
                      : index === step
                        ? "You are here"
                        : "Up next"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="surface-inset mt-auto hidden border p-5 lg:block">
          <Icon name="bulb" className="mb-3 size-5 text-dash-accent" />
          <p className="text-sm">A starting point, not a forever plan.</p>
          <p className="mt-2 text-xs leading-5 text-dash-muted">
            You can update your financial details and goals from your dashboard
            anytime. Your progress is saved on this device after each step.
          </p>
        </div>
      </aside>
      <div className="onboarding-workspace">
        <div className="mb-4">
          <div className="mb-3 flex justify-between text-xs text-dash-muted">
            <span>Getting started</span>
            <span>Step {step + 1} of 3</span>
          </div>
          <ProgressBar
            value={(step + 1) * (100 / 3)}
            label="Onboarding progress"
          />
        </div>
        <form
          ref={deckRef}
          className="dash-form onboarding-deck"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <section
            ref={(el) => {
              sectionRefs.current[0] = el;
            }}
            data-step-index={0}
            id="onboarding-step-0"
            data-fv-card="Your money"
            className="dash-panel dash-highlight onboarding-card onboarding-deck-section"
            aria-labelledby="onboarding-step-0-heading"
          >
            <div className="onboarding-step-icon">
              <Icon name="wallet" className="size-6" />
            </div>
            <div className="mb-3">
              <h2
                id="onboarding-step-0-heading"
                ref={(el) => {
                  headingRefs.current[0] = el;
                }}
                tabIndex={-1}
                className="text-title leading-tight font-medium tracking-tight"
              >
                Your money
              </h2>
              <p className="mt-3 text-sm leading-6 text-dash-muted">
                Your name, payday and monthly income — the facts your plan
                starts from.
              </p>
            </div>
            <fieldset disabled={saving} className="min-w-0 space-y-5">
              <legend className="sr-only">Your money</legend>
              <label>
                Display name
                <input
                  className="dash-input w-full"
                  autoComplete="name"
                  name="display_name"
                  placeholder="e.g. John Doe"
                  maxLength={80}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    clear("display_name");
                  }}
                  {...fieldA11y("display_name")}
                />
                {errorFor("display_name")}
              </label>
              <label>
                Payday (day of month)
                <select
                  className="dash-input w-full"
                  value={payday}
                  onChange={(event) => {
                    setPayday(Number(event.target.value));
                    clear("payday");
                  }}
                  {...fieldA11y("payday")}
                >
                  {paydayOptions.map((day) => (
                    <option key={day} value={day}>
                      Day {day}
                    </option>
                  ))}
                </select>
                {errorFor("payday")}
              </label>
              <label>
                Monthly income (₹)
                <input
                  className="dash-input w-full"
                  inputMode="decimal"
                  name="monthly_income"
                  placeholder="e.g. 50,000"
                  value={income}
                  onChange={(event) => {
                    setIncome(event.target.value);
                    clear("monthly_income");
                  }}
                  {...fieldA11y("monthly_income")}
                />
                {errorFor("monthly_income")}
              </label>
              <label>
                Fixed expenses per month (₹)
                <input
                  className="dash-input w-full"
                  inputMode="decimal"
                  name="fixed_expenses"
                  placeholder="e.g. 25,000 — rent, bills and other fixed costs"
                  value={fixedExpenses}
                  onChange={(event) => {
                    setFixedExpenses(event.target.value);
                    clear("fixed_expenses");
                  }}
                  {...fieldA11y("fixed_expenses")}
                />
                {errorFor("fixed_expenses")}
              </label>
              <label>
                Do you already invest?
                <select
                  className="dash-input w-full"
                  value={investing}
                  onChange={(event) => {
                    setInvesting(event.target.value);
                    clear("already_investing");
                  }}
                  {...fieldA11y("already_investing")}
                >
                  <option value="">Choose an answer</option>
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
                {errorFor("already_investing")}
              </label>
              <div className="onboarding-note">
                <Icon
                  name="user"
                  className="size-5 shrink-0 text-dash-accent"
                />
                <p>
                  {name.trim()
                    ? `Welcome, ${name.trim()}. Let's make room for what matters to you.`
                    : "A familiar name. A fresh start for your finances."}
                </p>
              </div>
            </fieldset>
            <div className="onboarding-actions">
              <span />
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  className="text-xs text-dash-muted hover:text-dash-text hover:underline"
                  disabled={saving}
                  onClick={skip}
                >
                  Skip this step
                </button>
                <button
                  type="button"
                  className="dash-primary min-h-12 min-w-40 gap-3"
                  disabled={saving}
                  onClick={() => continueTo(1)}
                >
                  Continue
                  <Icon name="right" />
                </button>
              </span>
            </div>
          </section>

          <section
            ref={(el) => {
              sectionRefs.current[1] = el;
            }}
            data-step-index={1}
            id="onboarding-step-1"
            data-fv-card="Your month"
            className="dash-panel dash-highlight onboarding-card onboarding-deck-section"
            aria-labelledby="onboarding-step-1-heading"
          >
            <div className="onboarding-step-icon">
              <Icon name="pie" className="size-6" />
            </div>
            <div className="mb-3">
              <h2
                id="onboarding-step-1-heading"
                ref={(el) => {
                  headingRefs.current[1] = el;
                }}
                tabIndex={-1}
                className="text-title leading-tight font-medium tracking-tight"
              >
                Your month
              </h2>
              <p className="mt-3 text-sm leading-6 text-dash-muted">
                Pick the three categories that matter most and give each a
                share. The shares must add up to exactly 100%.
              </p>
            </div>
            <fieldset disabled={saving} className="min-w-0 space-y-5">
              <legend className="sr-only">Your month</legend>
              {top3.map((id, index) => (
                <div key={id} className="onboarding-budget-row">
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">Category {index + 1}</span>
                    <select
                      className="dash-input w-full"
                      value={id}
                      aria-label={`Budget category ${index + 1}`}
                      onChange={(event) => {
                        const next = [...top3];
                        next[index] = event.target.value;
                        setTop3(next);
                        const nextSplit = { ...split };
                        budgetCategories.forEach(({ id: cat }) => {
                          if (!next.includes(cat)) nextSplit[cat] = 0;
                        });
                        setSplit(nextSplit);
                      }}
                    >
                      {budgetCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="w-24 shrink-0">
                    <span className="sr-only">
                      Share for{" "}
                      {budgetCategories.find((c) => c.id === id)?.label}
                    </span>
                    <input
                      className="dash-input w-full"
                      inputMode="numeric"
                      type="number"
                      min={0}
                      max={100}
                      value={split[id] ?? 0}
                      onChange={(event) =>
                        setTop3Percent(index, Number(event.target.value))
                      }
                      aria-label={`Share percent for ${budgetCategories.find((c) => c.id === id)?.label}`}
                    />
                  </label>
                  <span className="text-xs text-dash-muted">%</span>
                </div>
              ))}
              <p className="text-xs text-dash-muted">
                Shares total{" "}
                {Object.values(split).reduce((sum, v) => sum + v, 0)}% — they
                must add up to 100%.
                {validMoney(normalizedIncome) && validSplit && (
                  <>
                    {" "}
                    That is{" "}
                    {top3
                      .map(
                        (id) =>
                          `${budgetCategories.find((c) => c.id === id)?.label} ${new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format((amountsFor(split, normalizedIncome)[id] ?? 0) / 100)}`,
                      )
                      .join(" · ")}
                    .
                  </>
                )}
              </p>
              {errorFor("budget_split")}
              <div className="onboarding-note">
                <Icon
                  name="calendar"
                  className="size-5 shrink-0 text-dash-accent"
                />
                <p>
                  Your monthly budget lives in{" "}
                  <Link href="/planning" className="font-medium underline">
                    Planning
                  </Link>{" "}
                  — review and adjust it there after setup.
                </p>
              </div>
            </fieldset>
            <div className="onboarding-actions">
              <button
                type="button"
                className="dash-small-button gap-1"
                disabled={saving}
                onClick={() => move(0)}
              >
                <Icon name="left" />
                Back
              </button>
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  className="text-xs text-dash-muted hover:text-dash-text hover:underline"
                  disabled={saving}
                  onClick={skip}
                >
                  Skip this step
                </button>
                <button
                  type="button"
                  className="dash-primary min-h-12 min-w-40 gap-3"
                  disabled={saving || !validSplit}
                  aria-describedby={
                    !validSplit ? "budget-continue-help" : undefined
                  }
                  onClick={() => continueTo(2)}
                >
                  Continue
                  <Icon name="right" />
                </button>
              </span>
            </div>
            {!validSplit && (
              <p
                id="budget-continue-help"
                className="text-right text-xs text-dash-muted"
              >
                Enter whole percentages that total 100% to continue.
              </p>
            )}
          </section>

          <section
            ref={(el) => {
              sectionRefs.current[2] = el;
            }}
            data-step-index={2}
            id="onboarding-step-2"
            data-fv-card="Your first goal"
            className="dash-panel dash-highlight onboarding-card onboarding-deck-section"
            aria-labelledby="onboarding-step-2-heading"
          >
            <div className="onboarding-step-icon">
              <Icon name="target" className="size-6" />
            </div>
            <div className="mb-3">
              <h2
                id="onboarding-step-2-heading"
                ref={(el) => {
                  headingRefs.current[2] = el;
                }}
                tabIndex={-1}
                className="text-title leading-tight font-medium tracking-tight"
              >
                Your first goal
              </h2>
              <p className="mt-3 text-sm leading-6 text-dash-muted">
                Name one goal to save toward, and pick up to three stocks to
                watch.
              </p>
            </div>
            <fieldset disabled={saving} className="min-w-0 space-y-5">
              <legend className="sr-only">Your first goal</legend>
              <fieldset className="min-w-0">
                <legend className="mb-2 text-sm text-dash-muted">
                  Pick up to 3 stocks to watch
                </legend>
                {watchlistOptions.length === 0 ? (
                  <p className="text-sm text-dash-muted">
                    Stock list is loading — or the market service is
                    unreachable. You can skip this and add stocks later.
                  </p>
                ) : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {watchlistOptions.map((symbol) => {
                      const checked = watchlist.includes(symbol);
                      return (
                        <li key={symbol}>
                          <label className="onboarding-budget-row cursor-pointer !py-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!checked && watchlist.length >= 3}
                              onChange={() =>
                                setWatchlist((current) =>
                                  checked
                                    ? current.filter((s) => s !== symbol)
                                    : [...current, symbol].slice(0, 3),
                                )
                              }
                            />
                            <span className="text-sm font-medium">
                              {symbol}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </fieldset>
              <label>
                Your first goal
                <input
                  className="dash-input w-full"
                  placeholder="e.g. Emergency fund"
                  maxLength={goalNameLimit}
                  value={goals[0]?.name ?? ""}
                  onChange={(event) => {
                    const next = goals.length ? [...goals] : [newGoal()];
                    next[0] = { ...next[0]!, name: event.target.value };
                    setGoals(next);
                    clear("goals.0.name");
                  }}
                  {...fieldA11y("goals.0.name")}
                />
                {errorFor("goals.0.name")}
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label>
                  Target (₹)
                  <input
                    className="dash-input w-full"
                    inputMode="decimal"
                    placeholder="e.g. 2,00,000"
                    value={goals[0]?.target_amount ?? ""}
                    onChange={(event) => {
                      const next = goals.length ? [...goals] : [newGoal()];
                      next[0] = {
                        ...next[0]!,
                        target_amount: event.target.value,
                      };
                      setGoals(next);
                      clear("goals.0.target_amount");
                    }}
                    {...fieldA11y("goals.0.target_amount")}
                  />
                  {errorFor("goals.0.target_amount")}
                </label>
                <label>
                  Deadline
                  <input
                    className="dash-input w-full"
                    type="date"
                    min={nextDay}
                    max="9999-12-31"
                    value={goals[0]?.target_date ?? ""}
                    onChange={(event) => {
                      const next = goals.length ? [...goals] : [newGoal()];
                      next[0] = {
                        ...next[0]!,
                        target_date: event.target.value,
                      };
                      setGoals(next);
                      clear("goals.0.target_date");
                    }}
                    {...fieldA11y("goals.0.target_date")}
                  />
                  {errorFor("goals.0.target_date")}
                </label>
              </div>
              {errorFor("goals")}
            </fieldset>
            {message && (
              <div
                role="alert"
                className="rounded-lg border border-dash-red/30 p-4 text-sm text-dash-red"
              >
                <p>{message}</p>
                {(failureStatus === 401 || failureStatus === 409) && (
                  <div className="mt-3 flex gap-4">
                    {failureStatus === 401 && (
                      <a
                        href="/auth/login"
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        Log in
                      </a>
                    )}
                    {failureStatus === 409 && (
                      <a href="/dashboard" className="underline">
                        Open dashboard
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="onboarding-actions">
              <button
                type="button"
                className="dash-small-button gap-1"
                disabled={saving}
                onClick={() => move(1)}
              >
                <Icon name="left" />
                Back
              </button>
              <button
                type="submit"
                className="dash-primary min-h-12 min-w-40 gap-3"
                disabled={saving}
              >
                {saving ? "Finishing…" : "Finish setup"}
                {!saving && <Icon name="right" />}
              </button>
            </div>
            <p className="text-center text-xs text-dash-muted" role="status">
              {saving
                ? "Saving your name, income, budgets, and goals…"
                : "Your progress is saved on this device after each step — close and come back any time."}
            </p>
          </section>
        </form>
      </div>
    </div>
  );
}

function amountsFor(
  split: Record<string, number>,
  income: string,
): Record<string, number> {
  try {
    return allocateBudget(income, split);
  } catch {
    return {};
  }
}
