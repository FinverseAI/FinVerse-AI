"use client";

import { useEffect, useState } from "react";
import type { AuthUser } from "../../auth/types";
import type { ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { Money } from "../../lib/money";
import { PanelHeading, ProgressBar } from "../(module-one)/dashboard/ui";
import AppShell from "../(module-one)/dashboard/app-shell";
import {
  displayReadiness,
  simulateReadiness,
  useReadiness,
} from "../../lib/readiness-client";
import { activityRequest } from "../(module-one)/dashboard/use-activity";
import type { ReadinessAssessment } from "../../lib/readiness";

type HistoryPoint = { month: string; score: number };

/**
 * The backend returns `{ history: [...] }`; a bare array is accepted
 * too so an older shape still renders. Anything else is not history.
 */
function historyPoints(data: unknown): unknown {
  if (Array.isArray(data)) return data;
  if (data !== null && typeof data === "object") {
    return (data as { history?: unknown }).history;
  }
  return null;
}

/**
 * Investment readiness page (items 73–74): the large score ring, the
 * five weighted factors each expandable to its inputs, score history,
 * and the "what moves the score" simulator. The dashboard keeps only
 * the compact card — both read the one score through the shared
 * `useReadiness` hook (item 34).
 *
 * History comes from the readiness-history store (agent C's backend
 * work) at /api/readiness/history, which returns
 * `{ history: [{ month, score, factors }] }` — one row per month. The
 * page shows today's single point until a second month is stored; it
 * never draws a fake line.
 */
export default function ReadinessView({
  user,
  profileData,
  initialTheme = "dark",
}: {
  user?: AuthUser;
  profileData: ProfileResponse;
  initialTheme?: WorkspaceTheme;
}) {
  const { result, loading, error, retry } = useReadiness();
  const [history, setHistory] = useState<HistoryPoint[] | null>(null);
  const [historyState, setHistoryState] = useState<
    "loading" | "ready" | "unavailable"
  >("loading");

  useEffect(() => {
    let active = true;
    activityRequest<unknown>("/api/readiness/history")
      .then((data) => {
        if (!active) return;
        const raw = historyPoints(data);
        if (
          Array.isArray(raw) &&
          raw.every(
            (point): point is HistoryPoint =>
              typeof point === "object" &&
              point !== null &&
              typeof (point as HistoryPoint).month === "string" &&
              typeof (point as HistoryPoint).score === "number",
          )
        ) {
          setHistory(raw);
          setHistoryState("ready");
        } else {
          setHistoryState("unavailable");
        }
      })
      .catch(() => {
        if (active) setHistoryState("unavailable");
      });
    return () => {
      active = false;
    };
  }, []);

  const assessment =
    result && result.available ? (result as ReadinessAssessment) : null;
  const display = assessment ? displayReadiness(assessment) : null;

  // Simulator state: sliders start at today's measured values.
  const surplusFactor = assessment?.factors.find(
    (factor) => factor.metric === "surplusRatePercent",
  );
  const emergencyFactor = assessment?.factors.find(
    (factor) => factor.metric === "emergencyFundMonths",
  );
  const concentrationFactor = assessment?.factors.find(
    (factor) => factor.metric === "largestHoldingWeightPercent",
  );
  const [simSurplus, setSimSurplus] = useState<number | null>(null);
  const [simMonths, setSimMonths] = useState<number | null>(null);
  const [simWeight, setSimWeight] = useState<number | null>(null);
  const surplus = simSurplus ?? surplusFactor?.surplus ?? 0;
  const months = simMonths ?? emergencyFactor?.months ?? 0;
  const weight =
    simWeight ?? concentrationFactor?.largestHoldingWeightPercent ?? 100;
  const simulation = assessment
    ? simulateReadiness(assessment, {
        surplus,
        emergencyMonths: months,
        largestHoldingWeightPercent: weight,
      })
    : null;

  const ringRadius = 84;
  const ringCircumference = 2 * Math.PI * ringRadius;

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      active="readiness"
      title="Investment readiness"
      subtitle="One deterministic score from your own figures — never a model guess. The same score shows on your dashboard."
    >
      {loading && (
        <div
          className="grid gap-3 lg:grid-cols-2"
          role="status"
          aria-label="Loading your readiness score"
        >
          <div className="dash-panel animate-pulse p-5">
            <div className="mx-auto size-48 rounded-full bg-dash-surface" />
            <div className="mx-auto mt-4 h-4 w-32 rounded bg-dash-surface" />
          </div>
          <div className="dash-panel animate-pulse space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="h-10 rounded bg-dash-surface" />
            ))}
          </div>
        </div>
      )}
      {error && (
        <div className="dash-panel p-5" role="alert">
          <p className="text-sm text-dash-red">
            Couldn&rsquo;t load your readiness score: {error}
          </p>
          <button
            type="button"
            className="dash-small-button mt-3"
            onClick={retry}
          >
            Try again
          </button>
        </div>
      )}
      {result && !result.available && (
        <div className="dash-panel p-5">
          <p className="text-sm text-dash-text">{result.reason}</p>
          {result.missing.length > 0 && (
            <p className="mt-2 text-sm text-dash-muted">
              Missing: {result.missing.join(", ")}.
            </p>
          )}
        </div>
      )}
      {assessment && display && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <section className="dash-panel p-5" aria-label="Your readiness score">
            <PanelHeading icon="target" title="Your score" />
            <div className="mt-4 flex flex-col items-center">
              <svg
                viewBox="0 0 200 200"
                className="size-52"
                role="img"
                aria-label={`Readiness score ${display.score} out of 100, ${display.band}`}
              >
                <circle
                  cx="100"
                  cy="100"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--color-dash-border, rgba(255,255,255,0.1))"
                  strokeWidth="12"
                />
                <circle
                  cx="100"
                  cy="100"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--color-dash-accent, #2dd4bf)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={
                    ringCircumference * (1 - display.score / 100)
                  }
                  transform="rotate(-90 100 100)"
                />
                <text
                  x="100"
                  y="102"
                  textAnchor="middle"
                  fontSize="44"
                  fontWeight="600"
                  fill="currentColor"
                >
                  {display.score}
                </text>
                <text
                  x="100"
                  y="128"
                  textAnchor="middle"
                  fontSize="12"
                  fill="currentColor"
                  opacity="0.7"
                >
                  out of 100 · {display.band}
                </text>
              </svg>
              <p className="mt-3 text-sm text-dash-muted">
                {display.asOfLabel}
                {display.stale
                  ? " · the prices behind this score are slightly out of date"
                  : ""}
              </p>
              {display.maxScore < display.scale && (
                <p className="mt-1 text-xs text-dash-muted">
                  Based on {display.maxScore} of {display.scale} points —{" "}
                  {assessment.factors
                    .filter((factor) => !factor.available)
                    .map((factor) => factor.name)
                    .join(", ")}{" "}
                  could not be measured.
                </p>
              )}
            </div>
            <div className="mt-5 border-t border-dash-border pt-4">
              <h3 className="text-sm font-medium">Score history</h3>
              {historyState === "loading" && (
                <p role="status" className="mt-2 text-sm text-dash-muted">
                  Loading score history…
                </p>
              )}
              {historyState === "unavailable" && (
                <p className="mt-2 text-sm text-dash-muted">
                  Score history is coming — we only have today&rsquo;s score so
                  far ({display.score}/100), so there is no line to draw yet.
                  Monthly scores will appear here once they are stored.
                </p>
              )}
              {historyState === "ready" && history && history.length > 1 && (
                <ul className="mt-3 space-y-2">
                  {history.map((point) => (
                    <li
                      key={point.month}
                      className="flex items-baseline justify-between gap-3 text-sm"
                    >
                      <span className="text-dash-muted">{point.month}</span>
                      <span className="font-mono">{point.score} / 100</span>
                    </li>
                  ))}
                </ul>
              )}
              {historyState === "ready" && history && history.length <= 1 && (
                <p className="mt-2 text-sm text-dash-muted">
                  Only one monthly score is stored so far (
                  {history[0]?.score ?? display.score}/100) — the line appears
                  once a second month is recorded.
                </p>
              )}
            </div>
          </section>

          <section className="dash-panel p-5" aria-label="Score factors">
            <PanelHeading icon="pie" title="What makes up the score" />
            <ul className="mt-4 space-y-3">
              {assessment.factors.map((factor) => (
                <li key={factor.name} className="surface-inset border">
                  <details className="p-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      {factor.name} —{" "}
                      {factor.available
                        ? `${factor.points} of ${factor.maxPoints} points`
                        : "Not measured"}
                    </summary>
                    <div className="mt-2 space-y-2">
                      {factor.available && (
                        <ProgressBar
                          value={(factor.points / factor.maxPoints) * 100}
                          label={`${factor.name} score`}
                          tone={
                            factor.points >= factor.maxPoints
                              ? "accent"
                              : factor.points === 0
                                ? "red"
                                : "warning"
                          }
                        />
                      )}
                      <p className="text-xs leading-5 text-dash-muted">
                        {factor.detail}
                      </p>
                      <p className="text-xs text-dash-muted">
                        Weight: {factor.maxPoints} points of 100.
                      </p>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            <div className="mt-5 border-t border-dash-border pt-4">
              <h3 className="text-sm font-medium">What would move the score</h3>
              {assessment.suggestions.length === 0 ? (
                <p className="mt-2 text-sm text-dash-muted">
                  Every factor is at full marks. Nothing to improve.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {assessment.suggestions.map((suggestion) => (
                    <li
                      key={suggestion.factor}
                      className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm"
                    >
                      <span>{suggestion.action}</span>
                      <span className="text-xs font-medium text-dash-accent">
                        +{suggestion.pointsGain} points
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
      {assessment && display && simulation && (
        <section
          className="dash-panel p-5"
          aria-label="What moves the score simulator"
        >
          <PanelHeading icon="chart" title="What moves the score" />
          <p className="mt-2 text-sm text-dash-muted">
            Move the sliders — the score recomputes live in your browser with
            the same deterministic formula. Nothing is saved until you act on
            it.
          </p>
          <div className="mt-4 grid gap-6 lg:grid-cols-3">
            <label className="block text-sm">
              Monthly surplus · {<Money value={surplus} />}
              <input
                type="range"
                min={0}
                max={Math.max(1, assessment.context.monthlyIncome)}
                step={500}
                value={surplus}
                onChange={(event) => setSimSurplus(Number(event.target.value))}
                className="mt-2 w-full accent-teal-400"
                aria-label="Monthly surplus in rupees"
              />
              <span className="text-xs text-dash-muted">
                Income {<Money value={assessment.context.monthlyIncome} />} a
                month.
              </span>
            </label>
            <label className="block text-sm">
              Emergency fund · {months.toFixed(1)} months
              <input
                type="range"
                min={0}
                max={6}
                step={0.5}
                value={months}
                onChange={(event) => setSimMonths(Number(event.target.value))}
                className="mt-2 w-full accent-teal-400"
                aria-label="Emergency fund cover in months"
              />
              <span className="text-xs text-dash-muted">
                6+ months is full marks.
              </span>
            </label>
            <label className="block text-sm">
              Largest holding · {weight.toFixed(0)}% of portfolio
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={weight}
                onChange={(event) => setSimWeight(Number(event.target.value))}
                className="mt-2 w-full accent-teal-400"
                aria-label="Largest holding weight in percent"
              />
              <span className="text-xs text-dash-muted">
                20% or less is full marks.
              </span>
            </label>
          </div>
          <div
            className="mt-5 flex flex-wrap items-baseline gap-3 border-t border-dash-border pt-4"
            aria-live="polite"
          >
            <p className="text-2xl font-semibold">
              {simulation.score}{" "}
              <span className="text-sm font-normal text-dash-muted">
                / 100 · {simulation.band}
              </span>
            </p>
            <p
              className={`text-sm font-medium ${simulation.delta >= 0 ? "text-dash-accent" : "text-dash-red"}`}
            >
              {simulation.delta >= 0 ? "+" : ""}
              {simulation.delta} points vs today&rsquo;s {display.score}
            </p>
            <button
              type="button"
              className="dash-small-button"
              onClick={() => {
                setSimSurplus(null);
                setSimMonths(null);
                setSimWeight(null);
              }}
            >
              Reset to today&rsquo;s figures
            </button>
          </div>
          <p className="mt-2 text-xs text-dash-muted">
            Simulated with the published readiness formula; portfolio volatility
            and debt stay at today&rsquo;s measured values.
          </p>
        </section>
      )}
      {profileData.profile === null && (
        <p className="dash-panel p-5 text-sm text-dash-muted">
          Complete your financial profile to get a readiness score.
        </p>
      )}
    </AppShell>
  );
}
