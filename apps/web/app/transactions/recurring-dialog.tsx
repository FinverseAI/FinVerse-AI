"use client";

/**
 * Week 6 (21 Dec 2026): recurring transactions (salary, rent, SIPs,
 * subscriptions). FinVerse adds each occurrence when it falls due; a
 * start date in the past adds the missed ones straight away.
 */
import { useCallback, useEffect, useState } from "react";
import { FvDialog } from "../../components/fv-dialog";
import { useGuest } from "../../components/guest";
import { notifyChanged } from "../../lib/activity-sync";
import { Money } from "../../lib/money";
import { transactionCategories } from "../(module-one)/dashboard/data";
import {
  activityRequest,
  activityError,
} from "../(module-one)/dashboard/use-activity";

type Frequency = "weekly" | "monthly" | "yearly";
type Rule = {
  id: string;
  name: string;
  amount: number;
  category: string;
  frequency: Frequency;
  startDate: string;
  nextDate: string | null;
  endDate: string | null;
  active: boolean;
};

const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};
const SPENDING = transactionCategories.filter((c) => c !== "Income");
const field =
  "mt-1 min-h-11 w-full rounded-xl border border-fv-hairline bg-fv-paper px-3 text-sm text-fv-ink";

function todayIst(): string {
  return new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

export function RecurringDialog({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  onChanged: () => void;
}) {
  const guest = useGuest();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(SPENDING[0] ?? "Others");
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [startDate, setStartDate] = useState(todayIst);
  const [endDate, setEndDate] = useState("");
  const [notice, setNotice] = useState("");

  // Bumping the revision reloads the list (fetch runs in the effect,
  // state is set in its callbacks).
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    activityRequest<Rule[]>("/api/recurring")
      .then((list) => {
        if (active) setRules(list);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(activityError(cause));
        setRules([]);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  function changed() {
    notifyChanged(["transactions", "dashboard", "readiness"]);
    onChanged();
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (!name.trim() || !(value > 0)) {
      setError("Enter a name and an amount above zero.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await activityRequest<Rule & { added: number }>(
        "/api/recurring",
        {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            amount: direction === "in" ? value : -value,
            category: direction === "in" ? "Income" : category,
            frequency,
            startDate,
            endDate: endDate || null,
          }),
        },
      );
      setName("");
      setAmount("");
      setEndDate("");
      setNotice(
        saved.added > 0
          ? `Saved. ${saved.added} past occurrence${saved.added === 1 ? " was" : "s were"} added to your transactions.`
          : "Saved. It will be added on each date from now on.",
      );
      load();
      changed();
    } catch (cause) {
      setError(activityError(cause));
    }
    setBusy(false);
  }

  async function act(rule: Rule, action: "pause" | "resume" | "delete") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "delete")
        await activityRequest(`/api/recurring/${encodeURIComponent(rule.id)}`, {
          method: "DELETE",
        });
      else
        await activityRequest(`/api/recurring/${encodeURIComponent(rule.id)}`, {
          method: "PUT",
          body: JSON.stringify({ active: action === "resume" }),
        });
      load();
      changed();
    } catch (cause) {
      setError(activityError(cause));
    }
    setBusy(false);
  }

  return (
    <FvDialog
      eyebrow="Automatic"
      title="Recurring transactions"
      onClose={onClose}
      busy={busy}
    >
      <div className="space-y-5 text-sm">
        <p className="text-fv-muted">
          Salary, rent, SIPs and subscriptions: FinVerse adds each one on its
          date, so you don&apos;t have to. Stopping one keeps what was already
          added.
        </p>

        {rules === null ? (
          <p className="text-fv-muted">Loading…</p>
        ) : rules.length === 0 ? (
          <p className="text-fv-muted">No recurring transactions yet.</p>
        ) : (
          <ul className="divide-y divide-fv-hairline rounded-2xl border border-fv-hairline">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <div>
                  <p className="font-semibold text-fv-ink">
                    {rule.name} · <Money value={rule.amount} />
                  </p>
                  <p className="text-xs text-fv-muted">
                    {FREQUENCY_LABEL[rule.frequency]} · {rule.category} ·{" "}
                    {rule.active
                      ? `next on ${rule.nextDate}`
                      : rule.endDate && rule.nextDate === null
                        ? "paused or finished"
                        : "paused"}
                    {rule.endDate ? ` · until ${rule.endDate}` : ""}
                  </p>
                </div>
                {!guest && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void act(rule, rule.active ? "pause" : "resume")
                      }
                      className="min-h-11 rounded-full border border-fv-hairline px-4 font-semibold text-fv-ink hover:bg-fv-sage/40"
                    >
                      {rule.active ? "Pause" : "Resume"}
                      <span className="sr-only"> {rule.name}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act(rule, "delete")}
                      className="min-h-11 rounded-full border border-fv-hairline px-4 font-semibold text-fv-ink hover:bg-fv-sage/40"
                    >
                      Stop
                      <span className="sr-only"> {rule.name}</span>
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {guest ? (
          <p className="text-fv-muted">
            The demo saves nothing. Create an account to add recurring
            transactions.
          </p>
        ) : (
          <form
            onSubmit={(e) => void add(e)}
            className="grid gap-3 border-t border-fv-hairline pt-4 sm:grid-cols-2"
          >
            <fieldset className="sm:col-span-2">
              <legend className="font-semibold text-fv-ink">
                Add a recurring transaction
              </legend>
              <div className="mt-2 flex gap-2">
                {(["out", "in"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={direction === value}
                    onClick={() => setDirection(value)}
                    className="min-h-11 rounded-full border border-fv-hairline px-4 text-fv-ink aria-pressed:border-fv-ink aria-pressed:bg-fv-sage/60 aria-pressed:font-semibold"
                  >
                    {value === "out" ? "Money out" : "Money in"}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="text-fv-muted">
              Name
              <input
                className={field}
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                placeholder={direction === "in" ? "Salary" : "Rent"}
              />
            </label>
            <label className="text-fv-muted">
              Amount (₹)
              <input
                className={field}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            {direction === "out" && (
              <label className="text-fv-muted">
                Category
                <select
                  className={field}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {SPENDING.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-fv-muted">
              How often
              <select
                className={field}
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as Frequency)}
              >
                <option value="weekly">Every week</option>
                <option value="monthly">Every month</option>
                <option value="yearly">Every year</option>
              </select>
            </label>
            <label className="text-fv-muted">
              First date
              <input
                type="date"
                className={field}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label className="text-fv-muted">
              Last date (optional)
              <input
                type="date"
                className={field}
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
            <div className="flex justify-end sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="fv-on-volt inline-flex min-h-11 items-center rounded-full bg-fv-volt px-5 font-bold"
              >
                {busy ? "Saving…" : "Save recurring"}
              </button>
            </div>
          </form>
        )}

        {error && (
          <p role="alert" className="font-semibold text-fv-ink">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="font-semibold text-fv-ink">
            {notice}
          </p>
        )}
      </div>
    </FvDialog>
  );
}
