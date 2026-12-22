"use client";

import { useEffect, useState } from "react";
import type { AuthUser } from "../../auth/types";
import type { ProfileResponse } from "../../lib/profile";
import type { WorkspaceTheme } from "../../lib/workspace-theme";
import { Money } from "../../lib/money";
import { PanelHeading, ProgressBar } from "../(module-one)/dashboard/ui";
import { CountUp, FvRing } from "../../components/fv-money";
import { ChartTable } from "../../components/chart-table";
import AppShell from "../(module-one)/dashboard/app-shell";
import {
  displayReadiness,
  readinessSimulatorDefaults,
  simulateReadiness,
  useReadiness,
} from "../../lib/readiness-client";
import { activityRequest } from "../(module-one)/dashboard/use-activity";
import type { ReadinessAssessment } from "../../lib/readiness";
import {
  claimToolLabel,
  formatClaimValues,
  isAiChatResponse,
  readinessAskContext,
  type AiChatResponse,
  type AiStatus,
} from "../../lib/ai";
import {
  aiErrorMessage,
  aiRequest,
  ReasoningIndicator,
  VerificationNote,
} from "../(module-one)/dashboard/ai-chat";
import type { Transaction } from "../(module-one)/dashboard/data";
import { monthlyBalanceHistory } from "../(module-one)/dashboard/spending-data";
import {
  reconstructSurplusSeries,
  scorePoint,
  type SurplusPoint,
} from "../../lib/readiness-trend";

type HistoryPoint = { month: string; score: number };

const CHART = {
  width: 560,
  height: 160,
  pad: { left: 28, right: 8, top: 10, bottom: 22 },
};

function monthShort(month: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "short",
  });
}

/**
 * Stored score line (2 Dec 2026): drawn only when the backend has two
 * or more monthly scores. One point is never a line.
 */
function ScoreTrendChart({ history }: { history: HistoryPoint[] }) {
  const { width, height, pad } = CHART;
  const points = history
    .map((point, index) => {
      const { x, y } = scorePoint(
        index,
        history.length,
        point.score,
        width,
        height,
        pad,
      );
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-3 w-full"
        role="img"
        aria-label={`Readiness score trend: ${history.map((point) => `${point.month} ${point.score} of 100`).join(", ")}`}
      >
        {[0, 50, 100].map((value) => {
          const { y } = scorePoint(0, 1, value, width, height, pad);
          return (
            <g key={value}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="var(--color-fv-hairline)"
                strokeWidth={1}
              />
              <text
                x={pad.left - 6}
                y={y + 3}
                textAnchor="end"
                fontSize={11}
                fill="var(--color-fv-muted)"
              >
                {value}
              </text>
            </g>
          );
        })}
        <polyline
          points={points}
          fill="none"
          stroke="var(--color-fv-volt)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {history.map((point, index) => {
          const { x, y } = scorePoint(
            index,
            history.length,
            point.score,
            width,
            height,
            pad,
          );
          return (
            <g key={point.month}>
              <circle cx={x} cy={y} r={3.5} fill="var(--color-fv-volt)" />
              <text
                x={x}
                y={height - 6}
                textAnchor="middle"
                fontSize={11}
                fill="var(--color-fv-muted)"
              >
                {monthShort(point.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <ChartTable
        label="Readiness score trend"
        columns={["Month", "Score (of 100)"]}
        rows={history.map((point) => [point.month, String(point.score)])}
      />
    </>
  );
}

/**
 * Reconstructed surplus bars (2 Dec 2026): one bar per month with
 * recorded income, height ∝ surplus rate, the zero line in the
 * middle. This is the surplus factor only — not the full score.
 */
function SurplusBars({ series }: { series: SurplusPoint[] }) {
  const width = 560;
  const height = 120;
  const pad = { left: 28, right: 8, top: 10, bottom: 22 };
  const max = Math.max(
    0.1,
    ...series.map((point) => Math.abs(point.surplusRate)),
  );
  const zeroY = pad.top + (height - pad.top - pad.bottom) / 2;
  const half = height - pad.top - pad.bottom;
  const slot = (width - pad.left - pad.right) / series.length;
  const barWidth = Math.min(28, slot * 0.6);
  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-3 w-full"
        role="img"
        aria-label={`Monthly surplus rate: ${series.map((point) => `${point.month} ${Math.round(point.surplusRate * 100)} percent`).join(", ")}`}
      >
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={zeroY}
          y2={zeroY}
          stroke="var(--color-fv-hairline)"
          strokeWidth={1}
        />
        {series.map((point, index) => {
          const barHeight = (Math.abs(point.surplusRate) / max) * (half / 2);
          const x = pad.left + index * slot + (slot - barWidth) / 2;
          return (
            <g key={point.month}>
              <rect
                x={x}
                y={point.surplusRate >= 0 ? zeroY - barHeight : zeroY}
                width={barWidth}
                height={Math.max(1, barHeight)}
                rx={2}
                fill={
                  point.surplusRate >= 0
                    ? "var(--color-fv-ink)"
                    : "var(--color-fv-loss)"
                }
              />
              <text
                x={x + barWidth / 2}
                y={height - 6}
                textAnchor="middle"
                fontSize={11}
                fill="var(--color-fv-muted)"
              >
                {monthShort(point.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <ChartTable
        label="Monthly surplus rate"
        columns={["Month", "Surplus rate"]}
        rows={series.map((point) => [
          point.month,
          `${Math.round(point.surplusRate * 100)}%`,
        ])}
      />
    </>
  );
}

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
 * page draws the stored score as a line once two months exist, and
 * shows today's single point until then; it never draws a fake line.
 * Below it, a second chart reconstructs the monthly surplus rate
 * from recorded income and expenses (lib/readiness-trend) — the one
 * factor that genuinely varies month to month — clearly labelled as
 * reconstructed, skipping months with no recorded income.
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
  const [surplusSeries, setSurplusSeries] = useState<SurplusPoint[] | null>(
    null,
  );

  // A1 restore (2 Dec 2026): "Explain my score" — the old dashboard
  // ReadinessCard's explain flow, moved to this page when the card was
  // removed by the 1 Dec restructure. Same route, same guardrail, same
  // rendering (claims + sources + fallback), including the status
  // check first: when AI is known to be unconfigured there is no
  // narrative to generate, so say so at once instead of a 150s wait.
  const [explanation, setExplanation] = useState<AiChatResponse | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [explainError, setExplainError] = useState("");
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiStatusError, setAiStatusError] = useState(false);
  const [explainController, setExplainController] =
    useState<AbortController | null>(null);
  const [explainCancelled, setExplainCancelled] = useState(false);

  useEffect(() => {
    let active = true;
    activityRequest<AiStatus>("/api/ai/status")
      .then((data) => {
        if (!active) return;
        setAiStatus(data);
        setAiStatusError(false);
      })
      .catch(() => {
        // A failed check is its own state: explain still runs (the
        // backend falls back to raw metrics), but the user is told the
        // setup could not be checked instead of hearing nothing.
        if (active) setAiStatusError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  async function explain() {
    if (explaining) return;
    // Check status first, as the chat does: when AI is known to be
    // not ready (no key, $0 balance, or an unverifiable balance),
    // no narrative can come back — and unlike the chat, the numbers
    // here are already on screen, so there is nothing to fall back
    // to. Say so at once instead of a 150s wait. When the status is
    // unknown (still loading, or the check itself failed), run anyway
    // and let the backend fallback handle it.
    if (aiStatus !== null && !aiStatus.ready) {
      setExplainError(
        aiStatus.reason ??
          "AI explanations aren't set up yet, so there's no narrative to generate. The score, factor breakdown, and suggestions above already show your numbers.",
      );
      return;
    }
    const controller = new AbortController();
    setExplainError("");
    setExplainCancelled(false);
    setExplanation(null);
    setExplainController(controller);
    setExplaining(true);
    try {
      const data = await aiRequest<unknown>(
        "/api/ai/explain-readiness",
        {},
        controller.signal,
      );
      if (!isAiChatResponse(data)) {
        throw new Error(
          "The AI service returned an unexpected response. Please try again.",
        );
      }
      setExplanation(data);
    } catch (caught: unknown) {
      if (controller.signal.aborted) {
        setExplainCancelled(true);
      } else {
        setExplainError(aiErrorMessage(caught));
      }
    } finally {
      setExplaining(false);
      setExplainController(null);
    }
  }

  function cancelExplain() {
    explainController?.abort();
  }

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

  // Reconstructed surplus series (2 Dec 2026): monthly income and
  // expenses come from the same /api/transactions the dashboard
  // reads. Months with no recorded income are skipped by the helper
  // — the series is honest about what it is, and it is labelled so
  // below. It loads independently of the score history.
  useEffect(() => {
    let active = true;
    activityRequest<Transaction[]>("/api/transactions")
      .then((rows) => {
        if (!active) return;
        setSurplusSeries(
          reconstructSurplusSeries(monthlyBalanceHistory(rows ?? [])),
        );
      })
      .catch(() => {
        if (active) setSurplusSeries([]);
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
        /* Editorial bands (2 Dec 2026): §01 score + factors is the
           cream band — the score hero flattens via the existing
           .readiness-score-card rule, the factor tiles via the
           doubled-class surface-inset rule; both sections keep their
           padding, nested in the grid. */
        <div className="fv-band fv-band--cream">
          <div className="grid gap-3 lg:grid-cols-2">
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
                <h2 className="text-base font-semibold">Score history</h2>
                {historyState === "loading" && (
                  <p role="status" className="mt-2 text-sm text-fv-muted">
                    Loading score history…
                  </p>
                )}
                {historyState === "unavailable" && (
                  <p className="mt-2 text-sm text-fv-muted">
                    Score history is coming — we only have today&rsquo;s score
                    so far ({display.score}/100), so there is no line to draw
                    yet. Monthly scores will appear here once they are stored.
                  </p>
                )}
                {historyState === "ready" && history && history.length > 1 && (
                  <ScoreTrendChart history={history} />
                )}
                {historyState === "ready" && history && history.length <= 1 && (
                  <p className="mt-2 text-sm text-fv-muted">
                    Only one monthly score is stored so far (
                    {history[0]?.score ?? display.score}/100) — the line appears
                    once a second month is recorded.
                  </p>
                )}
                {surplusSeries !== null && surplusSeries.length > 0 && (
                  <div className="mt-4 border-t border-fv-hairline pt-3">
                    <h3 className="text-sm font-medium">
                      Monthly surplus rate — reconstructed
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-fv-muted">
                      Reconstructed from recorded income and expenses — the
                      surplus factor only, not the full score. Months with no
                      recorded income are skipped; nothing is interpolated.
                    </p>
                    <SurplusBars series={surplusSeries} />
                  </div>
                )}
              </div>
            </section>

            <section
              id="readiness-factors"
              data-fv-card="What makes up the score"
              className="flex flex-col rounded-[22px] border border-fv-hairline bg-fv-paper p-5 text-fv-ink"
              aria-label="Score factors"
            >
              <PanelHeading icon="pie" title="What makes up the score" />
              <ul className="mt-4 flex-1 space-y-3">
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
                <h2 className="text-base font-semibold">
                  What would move the score
                </h2>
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
        </div>
      )}
      {assessment && display && (
        /* Editorial bands (2 Dec 2026): §02 "Explain my score" is
           the sage band — a direct child of the band, so its card
           chrome and padding go (the band provides the padding). */
        <div className="fv-band fv-band--sage">
          <section
            id="readiness-explain"
            data-fv-card="Explain my score"
            className="text-fv-ink"
            aria-label="Explain my score"
            aria-busy={explaining}
          >
            <PanelHeading icon="bulb" title="Explain my score" />
            <p className="mt-2 text-sm leading-6 text-fv-muted">
              Ask FinVerse AI why your score is {display.score} — the answer
              cites the same factors above, checked by the guardrail. The score
              itself is computed in code, never by the model.
            </p>
            {aiStatusError && (
              <p className="mt-2 text-xs text-fv-muted">
                Couldn&rsquo;t check whether AI explanations are set up — the
                button still tries, and the service falls back to your numbers.
              </p>
            )}
            <button
              type="button"
              className="dash-small-button mt-4"
              onClick={explain}
              disabled={explaining}
            >
              {explaining ? "Explaining…" : "Explain my score"}
            </button>
            <div className="mt-4" aria-live="polite">
              {explaining && (
                <div className="flex flex-wrap items-center gap-3">
                  <ReasoningIndicator />
                  <button
                    type="button"
                    className="dash-small-button"
                    onClick={cancelExplain}
                  >
                    Cancel
                  </button>
                </div>
              )}
              {explainCancelled && !explaining && (
                <p className="text-sm text-fv-muted">Request cancelled.</p>
              )}
              {explainError && (
                <p role="alert" className="text-sm text-fv-loss">
                  {explainError}
                </p>
              )}
              {explanation && !explaining && (
                <div className="space-y-4">
                  {explanation.fallback ? (
                    <p className="text-sm text-fv-muted">
                      {explanation.fallbackReason}
                    </p>
                  ) : (
                    <div>
                      {explanation.refused && (
                        <p className="text-sm font-medium text-fv-ink">
                          FinVerse AI can&rsquo;t explain that one.
                        </p>
                      )}
                      {explanation.answer && (
                        <p className="mt-1 text-sm leading-6 text-fv-ink">
                          {explanation.answer}
                        </p>
                      )}
                      <VerificationNote
                        verification={explanation.verification}
                      />
                      {explanation.claims.length > 0 && (
                        <div className="mt-4">
                          <h3 className="text-xs font-medium tracking-widest text-fv-muted uppercase">
                            Evidence
                          </h3>
                          <ul className="mt-2 space-y-2">
                            {explanation.claims.map((claim, index) => (
                              <li
                                key={`${claim.source.tool}-${index}`}
                                className="rounded-lg border border-fv-hairline px-3 py-2 text-sm"
                              >
                                <p className="text-fv-ink">{claim.text}</p>
                                <p className="mt-1 text-xs text-fv-muted">
                                  <span className="font-medium">
                                    {claimToolLabel(claim.source.tool)}
                                  </span>
                                  {" · "}
                                  {formatClaimValues(claim.source.values)}
                                </p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                  <p className="border-t border-fv-hairline pt-3 text-xs text-fv-muted">
                    {explanation.disclaimer}
                    {explanation.model && (
                      <>
                        {" "}
                        · Answered by{" "}
                        <span className="font-mono">{explanation.model}</span>
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
      {assessment && display && simulation && (
        /* Editorial bands (2 Dec 2026): §03 simulator is the paper
           band — a direct child of the band, so its card chrome and
           padding go. */
        <div className="fv-band fv-band--paper">
          <section
            id="readiness-simulator"
            data-fv-card="What moves the score"
            className="text-fv-ink"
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
                  onChange={(event) =>
                    setSimSurplus(Number(event.target.value))
                  }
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
              Simulated with the published readiness formula; portfolio
              volatility and debt stay at today&rsquo;s measured values.
            </p>
          </section>
        </div>
      )}
      {assessment && display && (
        /* Editorial bands (2 Dec 2026): §04 exclusions is the forest
           band — the two sections inside the grid keep their padding
           but lose their card chrome (the first flattens via
           data-fv-card, the second is stripped in JSX). */
        <div className="fv-band fv-band--forest">
          <div className="grid gap-3 lg:grid-cols-2">
            <section
              id="readiness-exclusions"
              data-fv-card="What we don't include"
              className="p-5 text-fv-ink"
              aria-label="What the score does not include"
            >
              <PanelHeading icon="file" title="What we don't include" />
              <p className="mt-3 text-sm leading-6 text-fv-muted">
                The score is computed from the five factors above — your
                recorded figures only. It does not look at your credit score,
                your income growth, or any market forecast, and no model&rsquo;s
                opinion feeds into it. A factor that cannot be measured yet
                simply counts as unmeasured, never as a guess.
              </p>
            </section>
            <section
              className="p-5 text-fv-ink"
              aria-label="How the score changes"
            >
              <PanelHeading icon="chart" title="How the score changes" />
              <p className="mt-3 text-sm leading-6 text-fv-muted">
                The score recomputes from your latest figures whenever your
                transactions, bills or goals change — record a payment, add
                savings, rebalance a holding, and the next load shows the new
                score. One score per month is stored in Score history, so the
                line only grows as months pass. The dashboard and this page
                always show the same score, from the same calculation.
              </p>
            </section>
          </div>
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
