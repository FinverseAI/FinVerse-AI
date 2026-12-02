"use client";

import { useEffect, useState } from "react";
import type { AuthUser } from "../../auth/types";
import type { ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { Money } from "../../lib/money";
import { PanelHeading, ProgressBar } from "../(module-one)/dashboard/ui";
import { CountUp, FvRing } from "../../components/fv-money";
import AppShell from "../(module-one)/dashboard/app-shell";
import {
  displayReadiness,
  readinessSimulatorDefaults,
  simulateReadiness,
  useReadiness,
} from "../../lib/readiness-client";
import { activityRequest } from "../(module-one)/dashboard/use-activity";
import type { ReadinessAssessment } from "../../lib/readiness";
import { readinessAskContext } from "../../lib/ai";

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
  initialTheme = "light",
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
  // Fix 7 — the global AI chat sidebar's page context: the score this
  // page already shows, from the same assessment. The effect keys on
  // the score and band (primitives), not the display object, so it
  // dispatches once per score instead of once per render.
  const readinessScore = display?.score ?? null;
  const readinessBand = display?.band ?? null;
  useEffect(() => {
    if (readinessScore === null || readinessBand === null) return;
    window.dispatchEvent(
      new CustomEvent("finverse:ask-context", {
        detail: readinessAskContext({
          score: readinessScore,
          band: readinessBand,
        }),
      }),
    );
  }, [readinessScore, readinessBand]);

  // Simulator state: sliders start at today's measured values, from
  // the one shared default object (L5) — the same inputs the
  // dashboard card's foundations box reads.
  const defaults = readinessSimulatorDefaults(assessment);
  const [simSurplus, setSimSurplus] = useState<number | null>(null);
  const [simMonths, setSimMonths] = useState<number | null>(null);
  const [simWeight, setSimWeight] = useState<number | null>(null);
  const surplus = simSurplus ?? defaults.surplus;
  const months = simMonths ?? defaults.emergencyMonths;
  const weight = simWeight ?? defaults.largestHoldingWeightPercent;
  const simulation = assessment
    ? simulateReadiness(assessment, {
        surplus,
        emergencyMonths: months,
        largestHoldingWeightPercent: weight,
      })
    : null;

  return (
    <AppShell
      user={user}
      initialTheme={initialTheme}
      title="Investment readiness"
      subtitle="One deterministic score from your own figures — never a model guess. The same score shows on your dashboard."
    >
      {loading && (
        <div
          className="grid gap-3 lg:grid-cols-2"
          role="status"
          aria-label="Loading your readiness score"
        >
          <div className="animate-pulse rounded-[22px] border border-fv-hairline bg-fv-paper p-5">
            <div className="mx-auto size-48 rounded-full bg-fv-paper" />
            <div className="mx-auto mt-4 h-4 w-32 rounded bg-fv-paper" />
          </div>
          <div className="animate-pulse space-y-3 rounded-[22px] border border-fv-hairline bg-fv-paper p-5">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="h-10 rounded bg-fv-paper" />
            ))}
          </div>
        </div>
      )}
      {error && (
        <div
          className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
          role="alert"
        >
          <p className="text-sm text-fv-loss">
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
        <div className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink">
          <p className="text-sm text-fv-ink">{result.reason}</p>
          {result.missing.length > 0 && (
            <p className="mt-2 text-sm text-fv-muted">
              Missing: {result.missing.join(", ")}.
            </p>
          )}
        </div>
      )}
      {assessment && display && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {/* Phase 3 — score hero: giant serif 84/100 in a forest card
              with the ring; the same score the dashboard shows, from
              the same calculation (single source of truth, §7 #1). */}
          <section
            className="readiness-score-card rounded-[22px] p-5 text-fv-ink sm:p-6"
            id="readiness-score"
            data-fv-card="Readiness score"
            aria-label="Your readiness score"
          >
            <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
              Readiness / Score
            </p>
            <div className="mt-5 flex flex-col items-center text-center">
              <FvRing
                value={display.score}
                size={208}
                stroke={14}
                label={`Readiness score ${display.score} out of 100, ${display.band}`}
              >
                <span>
                  <span className="block font-fv-serif text-7xl leading-none font-bold tabular-nums">
                    <CountUp
                      value={display.score}
                      format={(current) => String(Math.round(current))}
                      from={0}
                    />
                    <span className="text-3xl text-fv-muted">/100</span>
                  </span>
                  <span className="mt-2 block text-sm font-semibold">
                    {display.band}
                  </span>
                </span>
              </FvRing>
              <p className="mt-4 text-sm text-fv-ink/80">
                {display.asOfLabel}
                {display.stale
                  ? " · the prices behind this score are slightly out of date"
                  : ""}
              </p>
              {display.maxScore < display.scale && (
                <p className="mt-1 text-xs text-fv-muted">
                  Based on {display.maxScore} of {display.scale} points —{" "}
                  {assessment.factors
                    .filter((factor) => !factor.available)
                    .map((factor) => factor.name)
                    .join(", ")}{" "}
                  could not be measured.
                </p>
              )}
              <p className="mt-3 text-xs leading-5 text-fv-muted">
                Educational only — this score is not financial advice.
              </p>
            </div>
            <div className="mt-5 border-t border-fv-hairline pt-4">
              <h3 className="text-sm font-medium">Score history</h3>
              {historyState === "loading" && (
                <p role="status" className="mt-2 text-sm text-fv-muted">
                  Loading score history…
                </p>
              )}
              {historyState === "unavailable" && (
                <p className="mt-2 text-sm text-fv-muted">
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
                      <span className="text-fv-muted">{point.month}</span>
                      <span className="font-mono">{point.score} / 100</span>
                    </li>
                  ))}
                </ul>
              )}
              {historyState === "ready" && history && history.length <= 1 && (
                <p className="mt-2 text-sm text-fv-muted">
                  Only one monthly score is stored so far (
                  {history[0]?.score ?? display.score}/100) — the line appears
                  once a second month is recorded.
                </p>
              )}
            </div>
          </section>

          <section
            id="readiness-factors"
            data-fv-card="What makes up the score"
            className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
            aria-label="Score factors"
          >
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
                      <p className="text-xs leading-5 text-fv-muted">
                        {factor.detail}
                      </p>
                      <p className="text-xs text-fv-muted">
                        Weight: {factor.maxPoints} points of 100.
                      </p>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            <div className="mt-5 border-t border-fv-hairline pt-4">
              <h3 className="text-sm font-medium">What would move the score</h3>
              {assessment.suggestions.length === 0 ? (
                <p className="mt-2 text-sm text-fv-muted">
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
                      <span className="text-xs font-medium text-fv-gain">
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
          id="readiness-simulator"
          data-fv-card="What moves the score"
          className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
          aria-label="What moves the score simulator"
        >
          <PanelHeading icon="chart" title="What moves the score" />
          <p className="mt-2 text-sm text-fv-muted">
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
                className="mt-2 w-full accent-fv-volt"
                aria-label="Monthly surplus in rupees"
              />
              <span className="text-xs text-fv-muted">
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
                className="mt-2 w-full accent-fv-volt"
                aria-label="Emergency fund cover in months"
              />
              <span className="text-xs text-fv-muted">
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
                className="mt-2 w-full accent-fv-volt"
                aria-label="Largest holding weight in percent"
              />
              <span className="text-xs text-fv-muted">
                20% or less is full marks.
              </span>
            </label>
          </div>
          <div
            className="mt-5 flex flex-wrap items-baseline gap-3 border-t border-fv-hairline pt-4"
            aria-live="polite"
          >
            <p className="text-2xl font-semibold">
              {simulation.score}{" "}
              <span className="text-sm font-normal text-fv-muted">
                / 100 · {simulation.band}
              </span>
            </p>
            <p
              className={`text-sm font-medium ${simulation.delta >= 0 ? "text-fv-gain" : "text-fv-loss"}`}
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
          <p className="mt-2 text-xs text-fv-muted">
            Simulated with the published readiness formula; portfolio volatility
            and debt stay at today&rsquo;s measured values.
          </p>
        </section>
      )}
      {assessment && display && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <section
            id="readiness-exclusions"
            data-fv-card="What we don't include"
            className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
            aria-label="What the score does not include"
          >
            <PanelHeading icon="file" title="What we don't include" />
            <p className="mt-3 text-sm leading-6 text-fv-muted">
              The score is computed from the five factors above — your recorded
              figures only. It does not look at your credit score, your income
              growth, or any market forecast, and no model&rsquo;s opinion feeds
              into it. A factor that cannot be measured yet simply counts as
              unmeasured, never as a guess.
            </p>
          </section>
          <section
            className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
            aria-label="How the score changes"
          >
            <PanelHeading icon="chart" title="How the score changes" />
            <p className="mt-3 text-sm leading-6 text-fv-muted">
              The score recomputes from your latest figures whenever your
              transactions, bills or goals change — record a payment, add
              savings, rebalance a holding, and the next load shows the new
              score. One score per month is stored in Score history, so the line
              only grows as months pass. The dashboard and this page always show
              the same score, from the same calculation.
            </p>
          </section>
        </div>
      )}
      {profileData.profile === null && (
        <p className="rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-sm text-fv-muted">
          Complete your financial profile to get a readiness score.
        </p>
      )}
    </AppShell>
  );
}
