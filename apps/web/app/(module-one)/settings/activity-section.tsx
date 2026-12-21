"use client";

import { useEffect, useState } from "react";
import { useGuest } from "../../../components/guest";

/**
 * Week 7: Settings → Recent account activity. Sign-ins, password and
 * two-step changes, data exports and payments, newest first (the API
 * returns at most 50 and keeps them for a year). No IP addresses.
 */
type ActivityRow = { type: string; detail: string | null; at: string };

const LABELS: Record<string, string> = {
  account_created: "Account created",
  sign_in: "Signed in",
  password_changed: "Password changed",
  password_reset: "Password reset by email link",
  two_factor_enabled: "Two-step sign-in turned on",
  two_factor_disabled: "Two-step sign-in turned off",
  data_exported: "Data exported",
  payment: "Payment",
};

export function activityLabel(type: string): string {
  return LABELS[type] ?? "Account activity";
}

const timeFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function ActivitySection() {
  const isGuest = useGuest();
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/account/activity", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((data: unknown) => {
        if (!cancelled)
          setRows(Array.isArray(data) ? (data as ActivityRow[]) : []);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <h2 id="activity-heading" className="fv-section-title">
        Recent account activity
      </h2>
      <p className="mt-3 text-sm leading-6 text-dash-muted">
        Sign-ins, password and two-step changes, data exports and payments on
        your account. If something here wasn&apos;t you, change your password
        above and sign out your other devices.
      </p>
      {isGuest ? (
        <p className="mt-4 text-sm text-dash-muted">
          The guest demo has no account, so there is no activity to show.
        </p>
      ) : failed ? (
        <p className="mt-4 text-sm text-dash-muted" role="status">
          Activity couldn&apos;t be loaded right now. Try again later.
        </p>
      ) : rows === null ? (
        <p className="mt-4 text-sm text-dash-muted" role="status">
          Loading activity…
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-4 text-sm text-dash-muted">
          Nothing recorded yet. New sign-ins and changes will appear here.
        </p>
      ) : (
        <ul
          className="mt-4 divide-y divide-dash-border"
          aria-label="Account activity, newest first"
        >
          {rows.map((row, index) => (
            <li
              key={`${row.at}-${index}`}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5"
            >
              <span className="text-sm font-medium">
                {activityLabel(row.type)}
                {row.detail ? (
                  <span className="font-normal text-dash-muted">
                    {" "}
                    · {row.detail}
                  </span>
                ) : null}
              </span>
              <time dateTime={row.at} className="text-xs text-dash-muted">
                {timeFormat.format(new Date(row.at))}
              </time>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
