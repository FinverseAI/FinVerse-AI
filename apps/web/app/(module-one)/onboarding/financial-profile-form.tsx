"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  cents,
  fetchProfile,
  ProfileApiError,
  profileInput,
  type ProfileInput,
  type ProfileResponse,
} from "../../../lib/profile";
import {
  budgetPlan,
  goalNameLimit,
  paydayOptions,
  validGoalDate,
} from "../../../lib/onboarding";
import { todayIst } from "../../../lib/market";
import { ProgressBar } from "../dashboard/ui";
import { money } from "../dashboard/data";
import {
  goalReviewFacts,
  ReviewReceipt,
  ReviewStep,
} from "../dashboard/review-step";

const steps = ["Income", "Expenses", "Savings and goals", "Investing profile"];
const emptyGoal = () => ({
  name: "",
  target_amount: "",
  target_date: "",
  priority: "medium" as const,
});
const initial: ProfileInput = {
  employment_type: null,
  monthly_income: "",
  other_monthly_income: null,
  fixed_expenses: "",
  variable_expenses: "",
  existing_debt_total: null,
  current_savings: null,
  monthly_savings_target: "",
  goals: [emptyGoal()],
  investment_experience: null,
  risk_tolerance: null,
  already_investing: false,
  invested_amount: null,
  emergency_fund_months: null,
};
const moneyFields = [
  ["monthly_income", "Monthly income after tax", 0, false],
  ["other_monthly_income", "Other monthly income (optional)", 0, true],
  ["fixed_expenses", "Monthly fixed expenses", 1, false],
  ["variable_expenses", "Monthly variable expenses", 1, false],
  ["existing_debt_total", "Outstanding debt total (optional)", 1, true],
  ["current_savings", "Current savings (optional)", 2, true],
  ["monthly_savings_target", "Monthly savings target", 2, false],
  ["invested_amount", "Approximate invested amount (optional)", 3, true],
] as const;
const choiceFields = [
  [
    "employment_type",
    "Employment type",
    0,
    ["salaried", "self-employed", "student", "other"],
  ],
  [
    "investment_experience",
    "Investment experience",
    3,
    ["none", "beginner", "intermediate", "advanced"],
  ],
  ["risk_tolerance", "Risk tolerance", 3, ["low", "medium", "high"]],
  [
    "emergency_fund_months",
    "Emergency fund in months",
    3,
    ["0", "1-3", "3-6", "6+"],
  ],
] as const;

function validAmount(value: string | null, optional = false) {
  return (
    (optional && !value) ||
    (value !== null && /^\d{1,10}(\.\d{1,2})?$/.test(value))
  );
}

function validateStep(
  values: ProfileInput,
  step: number,
  existingGoals: ProfileResponse["goals"],
  nextDay: string,
) {
  const errors: Record<string, string> = {};
  for (const [key, , fieldStep, optional] of moneyFields) {
    if (fieldStep === step && !validAmount(values[key], optional))
      errors[key] =
        "Enter 0 to 9,999,999,999.99, with at most two decimal places.";
  }
  const income =
    cents(values.monthly_income) + cents(values.other_monthly_income);
  const expenses =
    cents(values.fixed_expenses) + cents(values.variable_expenses);
  if (step === 1 && expenses > income)
    errors.variable_expenses =
      "Fixed and variable expenses cannot exceed total monthly income.";
  if (step === 2) {
    if (expenses + cents(values.monthly_savings_target) > income)
      errors.monthly_savings_target =
        "Expenses and savings target together cannot exceed total monthly income.";
    if (!values.goals.length || values.goals.length > 50)
      errors.goals = "Add between 1 and 50 goals.";
    values.goals.forEach((goal, index) => {
      const prefix = `goals.${index}`;
      if (!goal.name.trim() || goal.name.trim().length > goalNameLimit)
        errors[`${prefix}.name`] =
          `Enter a goal name of 1 to ${goalNameLimit} characters.`;
      if (!validAmount(goal.target_amount) || cents(goal.target_amount) <= 0)
        errors[`${prefix}.target_amount`] =
          "Enter a target greater than zero, with at most two decimal places.";
      const unchanged =
        goal.id &&
        existingGoals.some(
          (previous) =>
            previous.id === goal.id &&
            previous.target_date === goal.target_date,
        );
      if (!unchanged && !validGoalDate(goal.target_date, nextDay))
        errors[`${prefix}.target_date`] = "Choose a future target date.";
    });
  }
  return errors;
}

function stepForField(key: string) {
  if (key.startsWith("goals")) return 2;
  if (key === "payday") return 0;
  return (
    moneyFields.find(([name]) => name === key)?.[2] ??
    choiceFields.find(([name]) => name === key)?.[2] ??
    3
  );
}

export default function FinancialProfileForm({
  initialData,
  initialStep = 0,
  onSaved,
  onCancel,
  onSavingChange,
}: {
  initialData?: ProfileResponse;
  initialStep?: number;
  onSaved?: (data: ProfileResponse) => void;
  onCancel?: () => void;
  onSavingChange?: (saving: boolean) => void;
}) {
  const router = useRouter();
  const [values, setValues] = useState<ProfileInput>(() =>
    initialData ? profileInput(initialData) : initial,
  );
  const [goalKeys, setGoalKeys] = useState(() =>
    values.goals.map((goal, index) => goal.id ?? `initial-${index}`),
  );
  const [step, setStep] = useState(initialStep);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [failureStatus, setFailureStatus] = useState(0);
  const [saving, setSaving] = useState(false);
  // Phase 4: the final save pauses on a review step listing the goals
  // being saved; only Confirm sends them. The receipt then shows the
  // saved goal's id as the reference.
  const [reviewGoals, setReviewGoals] = useState<ProfileInput["goals"] | null>(
    null,
  );
  const [savedProfile, setSavedProfile] = useState<ProfileResponse | null>(
    null,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const editing = Boolean(initialData?.onboarding_completed);
  const [nextDay] = useState(() => todayIst(new Date(Date.now() + 86_400_000)));

  function move(next: number) {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  function change<K extends keyof ProfileInput>(
    key: K,
    value: ProfileInput[K],
  ) {
    setValues((current) => ({
      ...current,
      [key]: value,
      ...(key === "monthly_income" &&
      current.budget_split &&
      validAmount(String(value))
        ? budgetPlan(String(value), current.budget_split)
        : {}),
    }));
    setErrors((current) => ({ ...current, [key]: "" }));
  }

  function errorFor(key: string) {
    return errors[key] ? (
      <span
        id={`error-${key}`}
        className="block text-xs text-dash-red"
        role="alert"
      >
        {errors[key]}
      </span>
    ) : null;
  }

  async function submit() {
    if (submitting.current) return;
    const nextErrors =
      step === 3
        ? (Object.assign(
            {},
            ...steps.map((_, index) =>
              validateStep(values, index, initialData?.goals ?? [], nextDay),
            ),
          ) as Record<string, string>)
        : validateStep(values, step, initialData?.goals ?? [], nextDay);
    setErrors(nextErrors);
    setMessage("");
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      move(stepForField(firstError));
      return;
    }
    if (step < 3) {
      move(step + 1);
      return;
    }
    if (!reviewGoals) {
      setReviewGoals(goalsToReview());
      return;
    }
    await saveProfile();
  }

  /** Goals the save will write: new ones, plus any edited existing one. */
  function goalsToReview() {
    const previous = initialData?.goals ?? [];
    const changed = values.goals.filter((goal) => {
      if (!goal.id) return true;
      const old = previous.find((item) => item.id === goal.id);
      return (
        !old ||
        old.name !== goal.name ||
        old.target_amount !== goal.target_amount ||
        old.target_date !== goal.target_date ||
        old.priority !== goal.priority
      );
    });
    return changed.length ? changed : values.goals;
  }

  async function saveProfile() {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    onSavingChange?.(true);
    try {
      const result = await fetchProfile(editing ? "PUT" : "POST", values);
      setSavedProfile(result);
    } catch (error) {
      if (error instanceof ProfileApiError) {
        setFailureStatus(error.status);
        setErrors(error.fields);
        const field = Object.keys(error.fields)[0];
        if (field) move(stepForField(field));
        if (error.status === 401) {
          setMessage(
            "Your session has expired. Log in again in another tab, then retry; your answers will remain here.",
          );
        } else if (error.status === 409 && !editing) {
          setMessage(
            "Your profile was already saved. Open the dashboard to continue.",
          );
        } else setMessage(error.message);
      } else {
        setFailureStatus(0);
        setMessage("Unable to save your profile. Please try again.");
      }
    } finally {
      submitting.current = false;
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  function finishSave() {
    if (!savedProfile) return;
    if (onSaved) onSaved(savedProfile);
    else {
      router.replace("/dashboard");
      router.refresh();
    }
  }

  if (savedProfile && reviewGoals) {
    const savedGoal = savedProfile.goals.find((goal) =>
      reviewGoals.some((reviewed) => reviewed.name.trim() === goal.name),
    );
    return (
      <div className="dash-form space-y-5">
        <ReviewReceipt
          reference={savedGoal?.id}
          summary={`Goal saved: ${reviewGoals
            .map(
              (goal) => `${goal.name} (${money(Number(goal.target_amount))})`,
            )
            .join(", ")}.`}
          onDone={finishSave}
        />
      </div>
    );
  }
  if (reviewGoals) {
    return (
      <div className="dash-form space-y-5">
        <ReviewStep
          title="Review your goals"
          intro="Check every goal before saving. Change anything that is wrong."
          facts={reviewGoals.flatMap((goal, index) =>
            goalReviewFacts(goal).map((fact) => ({
              ...fact,
              label: `Goal ${index + 1} · ${fact.label}`,
              onChange: () => {
                setMessage("");
                setReviewGoals(null);
                move(2);
              },
            })),
          )}
          confirmLabel={
            editing ? "Confirm and save changes" : "Confirm and complete"
          }
          onConfirm={() => void saveProfile()}
          onBack={() => {
            setMessage("");
            setReviewGoals(null);
            move(2);
          }}
          saving={saving}
          error={message}
        />
      </div>
    );
  }
  return (
    <form
      className="dash-form space-y-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="onboarding-progress">
        <p className="mb-2 text-xs text-dash-muted">Step {step + 1} of 4</p>
        <ProgressBar
          value={(step + 1) * 25}
          label="Financial profile progress"
        />
        <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-dash-muted">
          {steps.map((label, index) => (
            <li
              key={label}
              aria-current={index === step ? "step" : undefined}
              className={index === step ? "text-dash-accent" : ""}
            >
              {index + 1}. {label}
            </li>
          ))}
        </ol>
      </div>
      <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold">
        {steps[step]}
      </h2>
      {values.budget_split && (step === 1 || step === 2) && (
        <p className="text-xs leading-6 text-dash-muted">
          Expenses and your savings target come from your saved budget
          percentages. Use Manage budgets on the dashboard to change the
          allocation.
        </p>
      )}
      <fieldset disabled={saving} className="space-y-4 disabled:opacity-60">
        <legend className="sr-only">{steps[step]}</legend>
        {step === 0 && (
          <label className="block text-sm">
            Payday
            <select
              className="dash-input mt-1 w-full"
              value={values.payday ?? ""}
              onChange={(event) => change("payday", Number(event.target.value))}
            >
              <option value="" disabled>
                Choose a day of the month
              </option>
              {paydayOptions.map((day) => (
                <option key={day} value={day}>
                  Day {day}
                </option>
              ))}
            </select>
            <span className="text-xs text-dash-muted">
              Use the last day in months shorter than your selected day.
            </span>
            {errorFor("payday")}
          </label>
        )}
        {choiceFields
          .filter(([, , fieldStep]) => fieldStep === step)
          .map(([key, label, , options]) => (
            <label key={key} className="block text-sm">
              {label}
              <select
                className="dash-input mt-1 w-full"
                value={values[key] ?? ""}
                onChange={(event) =>
                  change(
                    key,
                    (event.target.value || null) as ProfileInput[typeof key],
                  )
                }
                aria-invalid={Boolean(errors[key])}
                aria-describedby={errors[key] ? `error-${key}` : undefined}
              >
                <option value="">Not specified</option>
                {options.map((option) => (
                  <option key={option} value={option}>
                    {option === "0"
                      ? "Less than 1 month"
                      : option.charAt(0).toUpperCase() +
                        option.slice(1).replace(/(\d)-(\d)/, "$1–$2")}
                  </option>
                ))}
              </select>
              {errorFor(key)}
            </label>
          ))}
        {step === 1 && (
          <p className="text-xs leading-5 text-dash-muted">
            Fixed expenses include rent, monthly EMIs, bills, and subscriptions.
            Variable expenses include food, travel, and shopping. Outstanding
            debt is informational; monthly EMIs are counted in fixed expenses.
          </p>
        )}
        {step === 3 && (
          <label className="block text-sm">
            Already investing?
            <select
              className="dash-input mt-1 w-full"
              value={values.already_investing ? "yes" : "no"}
              onChange={(event) => {
                const investing = event.target.value === "yes";
                setValues((current) => ({
                  ...current,
                  already_investing: investing,
                  invested_amount: investing ? current.invested_amount : null,
                }));
              }}
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
            {errorFor("already_investing")}
          </label>
        )}
        {moneyFields
          .filter(
            ([key, , fieldStep]) =>
              fieldStep === step &&
              (key !== "invested_amount" || values.already_investing),
          )
          .map(([key, label, , optional]) => {
            const derived =
              Boolean(values.budget_split) &&
              [
                "fixed_expenses",
                "variable_expenses",
                "monthly_savings_target",
              ].includes(key);
            return (
              <label key={key} className="block text-sm">
                {label} (₹)
                {derived && (
                  <span className="ml-2 text-xs text-dash-muted">
                    Auto-calculated
                  </span>
                )}
                <input
                  className="dash-input mt-1 w-full"
                  name={key}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="9999999999.99"
                  step="0.01"
                  readOnly={derived}
                  required={!optional}
                  value={values[key] ?? ""}
                  onChange={(event) =>
                    change(
                      key,
                      event.target.value === "" && optional
                        ? null
                        : event.target.value,
                    )
                  }
                  aria-invalid={Boolean(errors[key])}
                  aria-describedby={errors[key] ? `error-${key}` : undefined}
                />
                {errorFor(key)}
              </label>
            );
          })}
        {step === 2 && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold">Goals</h3>
            {values.goals.map((goal, index) => (
              <fieldset
                key={goalKeys[index]}
                className="surface-inset space-y-3 border border-dash-border p-5"
              >
                <legend className="px-1 text-xs">Goal {index + 1}</legend>
                {(
                  ["name", "target_amount", "target_date", "priority"] as const
                ).map((key) => {
                  const path = `goals.${index}.${key}`;
                  const update = (value: string) => {
                    change(
                      "goals",
                      values.goals.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, [key]: value } : item,
                      ),
                    );
                    setErrors((current) => ({ ...current, [path]: "" }));
                  };
                  return (
                    <label key={key} className="block text-sm">
                      {
                        {
                          name: "Goal name",
                          target_amount: "Target amount (₹)",
                          target_date: "Target date",
                          priority: "Priority",
                        }[key]
                      }
                      {key === "priority" ? (
                        <select
                          className="dash-input mt-1 w-full"
                          value={goal[key]}
                          onChange={(event) => update(event.target.value)}
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                      ) : (
                        <input
                          className="dash-input mt-1 w-full"
                          required
                          type={
                            key === "target_amount"
                              ? "number"
                              : key === "target_date"
                                ? "date"
                                : "text"
                          }
                          min={
                            key === "target_amount"
                              ? "0.01"
                              : key === "target_date"
                                ? goal.id &&
                                  initialData?.goals.some(
                                    (previous) =>
                                      previous.id === goal.id &&
                                      previous.target_date === goal.target_date,
                                  )
                                  ? undefined
                                  : nextDay
                                : undefined
                          }
                          max={
                            key === "target_amount"
                              ? "9999999999.99"
                              : key === "target_date"
                                ? "9999-12-31"
                                : undefined
                          }
                          maxLength={key === "name" ? goalNameLimit : undefined}
                          step={key === "target_amount" ? "0.01" : undefined}
                          value={goal[key]}
                          onChange={(event) => update(event.target.value)}
                          aria-invalid={Boolean(errors[path])}
                          aria-describedby={
                            errors[path] ? `error-${path}` : undefined
                          }
                        />
                      )}
                      {errorFor(path)}
                    </label>
                  );
                })}
                <button
                  className="dash-small-button"
                  type="button"
                  disabled={values.goals.length === 1}
                  onClick={() => {
                    change(
                      "goals",
                      values.goals.filter(
                        (_, itemIndex) => itemIndex !== index,
                      ),
                    );
                    setGoalKeys((keys) =>
                      keys.filter((_, itemIndex) => itemIndex !== index),
                    );
                    setErrors({});
                  }}
                >
                  Remove goal
                </button>
              </fieldset>
            ))}
            {errorFor("goals")}
            <button
              className="dash-small-button"
              type="button"
              disabled={values.goals.length >= 50}
              onClick={() => {
                change("goals", [...values.goals, emptyGoal()]);
                setGoalKeys((keys) => [...keys, crypto.randomUUID()]);
              }}
            >
              + Add goal
            </button>
          </div>
        )}
      </fieldset>
      {message && (
        <div role="alert" className="space-y-2 text-sm text-dash-red">
          <p>{message}</p>
          {(failureStatus === 401 || (failureStatus === 409 && !editing)) && (
            <div className="flex gap-4">
              {failureStatus === 401 && (
                <a
                  href="/auth/login"
                  target="_blank"
                  rel="noreferrer"
                  className="text-dash-accent underline"
                >
                  Log in
                </a>
              )}
              {failureStatus === 409 && (
                <a href="/dashboard" className="text-dash-accent underline">
                  Open dashboard
                </a>
              )}
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            className="dash-small-button"
            type="button"
            disabled={step === 0 || saving}
            onClick={() => {
              setErrors({});
              setMessage("");
              move(step - 1);
            }}
          >
            Back
          </button>
          {onCancel && (
            <button
              className="dash-small-button"
              type="button"
              disabled={saving}
              onClick={onCancel}
            >
              Cancel
            </button>
          )}
        </div>
        <button
          className="dash-primary px-4 py-2 disabled:opacity-60"
          type="submit"
          disabled={saving}
        >
          {saving
            ? "Saving..."
            : step === 3
              ? editing
                ? "Save changes"
                : "Complete onboarding"
              : "Next"}
        </button>
      </div>
      {saving && (
        <p className="text-xs text-dash-muted" role="status">
          Saving your financial profile...
        </p>
      )}
    </form>
  );
}
