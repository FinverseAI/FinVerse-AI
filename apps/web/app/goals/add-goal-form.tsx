"use client";

import { useState } from "react";
import type { FinancialGoal } from "../../lib/profile";
import { todayIst } from "../../lib/market";
import {
  activityError,
  activityRequest,
} from "../(module-one)/dashboard/use-activity";

/**
 * Add-goal form (missing-functionality audit, 4 Dec 2026): creates one
 * goal through POST /api/goals — the standalone endpoint — instead of
 * the old route, which saved the goal bundled inside a whole
 * PUT /api/profile. The start date defaults to today: it is the start
 * of the savings schedule goalPace() measures ahead/behind against.
 */
export default function AddGoalForm({
  onSaved,
  onCancel,
  onSavingChange,
}: {
  onSaved: () => void;
  onCancel: () => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const today = todayIst();
  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    const amount = Number(targetAmount);
    if (!trimmed || trimmed.length > 100) {
      setSaveError("Enter a goal name of 1 to 100 characters.");
      return;
    }
    if (!(amount > 0)) {
      setSaveError("Enter a target amount above ₹0.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || targetDate <= today) {
      setSaveError("Choose a target date in the future.");
      return;
    }
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      startDate > today ||
      startDate > targetDate
    ) {
      setSaveError(
        "Choose a start date no later than today and no later than the target date.",
      );
      return;
    }
    setSaving(true);
    onSavingChange(true);
    setSaveError("");
    try {
      await activityRequest<FinancialGoal>("/api/goals", {
        method: "POST",
        body: JSON.stringify({
          name: trimmed,
          target_amount: amount.toFixed(2),
          target_date: targetDate,
          priority,
          start_date: startDate,
        }),
      });
      onSaved();
    } catch (caught: unknown) {
      setSaveError(activityError(caught));
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }

  return (
    <form className="fv-form" onSubmit={submit}>
      <label>
        Goal name
        <input
          className="fv-input"
          name="name"
          required
          maxLength={100}
          placeholder="e.g. Emergency fund"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Target amount (₹)
          <input
            className="fv-input"
            name="target_amount"
            type="number"
            min="0.01"
            max="9999999999.99"
            step="0.01"
            required
            placeholder="0.00"
            value={targetAmount}
            onChange={(event) => setTargetAmount(event.target.value)}
          />
        </label>
        <label>
          Priority
          <select
            className="fv-input"
            name="priority"
            value={priority}
            onChange={(event) =>
              setPriority(event.target.value as "low" | "medium" | "high")
            }
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Start date
          <input
            className="fv-input"
            name="start_date"
            type="date"
            min="1900-01-01"
            max={today}
            required
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </label>
        <label>
          Target date
          <input
            className="fv-input"
            name="target_date"
            type="date"
            min="1900-01-01"
            max="9999-12-31"
            required
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </label>
      </div>
      <p className="text-sm leading-6 text-fv-muted">
        The pace is measured from the start date: what you should have saved by
        today on a straight line to the target date. Leave it on today unless
        you started saving earlier.
      </p>
      {saveError && (
        <p role="alert" className="text-sm leading-6 text-fv-loss">
          {saveError}
        </p>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          className="dash-small-button"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
        <button className="dash-primary" disabled={saving}>
          {saving ? "Saving…" : "Add goal"}
        </button>
      </div>
    </form>
  );
}
