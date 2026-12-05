"use client";

import { useEffect, useState } from "react";
import { PanelHeading, ProgressBar } from "./ui";
import { FvRing, FvVoltButton } from "../../../components/fv-money";
import { activityRequest } from "./use-activity";
import {
  aiErrorMessage,
  aiRequest,
  ReasoningIndicator,
  VerificationNote,
} from "./ai-chat";
import {
  claimToolLabel,
  formatClaimValues,
  isAiChatResponse,
  type AiChatResponse,
  type AiStatus,
} from "../../../lib/ai";
import { type ReadinessAssessment } from "../../../lib/readiness";
import { foundationsPoints, useReadiness } from "../../../lib/readiness-client";

/**
 * Investment readiness (Phase 4): the deterministic 0–100 score from
 * both modules, with its factor breakdown and what would move it.
 * The score is computed by the backend in code — never by the model.
 * "Explain my score" asks the reasoning model to explain WHY the
 * score is what it is, through the Phase 3 guardrail, and shows the
 * same verification badge as the Ask FinVerse AI chat.
 */

const BAND_TEXT: Record<ReadinessAssessment["band"], string> = {
  Ready: "Your foundations and portfolio both look sound.",
  Building: "On the way. The suggestions below say what moves it.",
  "Not ready": "Fix the cash-flow foundations before investing.",
};

export default function ReadinessCard() {
  // §7 #1 — the score comes from the shared useReadiness hook, the
  // same hook the readiness page reads: one endpoint, one
  // calculation, one deterministic score on both screens.
  const { result, loading, error, retry } = useReadiness();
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
        if (active) {
          setAiStatus(data);
          setAiStatusError(false);
        }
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

  const assessment =
    result && result.available ? (result as ReadinessAssessment) : null;
  const missingFactors = assessment
    ? assessment.factors.filter((factor) => !factor.available)
    : [];
  // Foundations as raw points (L5): the shared helper the readiness
  // page's simulator defaults come from. The old box rescaled these
  // points to a second /100 number (79) beside the one deterministic
  // score (84) — that second number is gone; the card shows the one
  // score above and the foundations as points here.
  const foundations = assessment ? foundationsPoints(assessment) : null;

  return (
    <section
      className="overflow-hidden rounded-[22px] border border-fv-hairline bg-fv-paper text-fv-ink"
      aria-label="Investment readiness"
      aria-busy={loading || explaining}
    >
      <div className="p-5">
        <PanelHeading icon="target" title="Investment readiness" />
        <div className="mt-4" aria-live="polite">
          {loading && (
            <p role="status" className="text-sm text-fv-muted">
              Loading your readiness score…
            </p>
          )}
          {error && (
            <div>
              <p role="alert" className="text-sm text-fv-loss">
                {error}
              </p>
              <button
                type="button"
                className="dash-small-button mt-3"
                onClick={retry}
              >
                Retry
              </button>
            </div>
          )}
          {result && !result.available && (
            <div>
              <p className="text-sm text-fv-ink">{result.reason}</p>
              {result.missing.length > 0 && (
                <p className="mt-2 text-sm text-fv-muted">
                  Missing: {result.missing.join(", ")}.
                </p>
              )}
            </div>
          )}
          {assessment && (
            <div className="space-y-5">
              <div className="surface-inset flex flex-wrap items-center justify-between gap-2 border p-3">
                <div>
                  <h3 className="text-xs font-medium tracking-widest uppercase">
                    Financial health
                  </h3>
                  <p className="mt-1 text-xs text-fv-muted">
                    Emergency savings, debt, and monthly surplus ·{" "}
                    {foundations?.measured ?? 0} of 3 measured
                  </p>
                </div>
                <strong className="text-xl">
                  {foundations === null || foundations.measured === 0
                    ? "Unavailable"
                    : `${foundations.earned} of ${foundations.max} points`}
                </strong>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-4">
                  <FvRing
                    value={assessment.score}
                    size={132}
                    label={`Investment readiness score ${assessment.score} out of ${assessment.scale}, ${assessment.band}`}
                  >
                    <span className="text-center">
                      <span className="block font-fv-serif text-4xl font-bold leading-none tabular-nums">
                        {assessment.score}
                      </span>
                      <span className="mt-1 block text-[11px] text-fv-muted">
                        out of {assessment.scale} · {assessment.band}
                      </span>
                    </span>
                  </FvRing>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-fv-muted">
                      {BAND_TEXT[assessment.band]}
                    </p>
                    <p className="mt-2 text-xs leading-5 text-fv-muted">
                      Educational only — this score is not financial advice. The
                      same score shows on the readiness page, from the same
                      calculation.
                    </p>
                  </div>
                </div>
                {assessment.maxScore < assessment.scale && (
                  <p className="mt-2 text-xs text-fv-muted">
                    Based on {assessment.maxScore} of {assessment.scale} points
                    · {missingFactors.map((factor) => factor.name).join(", ")}{" "}
                    could not be measured.
                  </p>
                )}
                {assessment.stale && (
                  <p className="mt-2 text-xs text-fv-muted">
                    The prices behind this score are slightly out of date.
                  </p>
                )}
              </div>

              <details className="surface-inset border p-3">
                <summary className="text-xs font-medium tracking-widest text-fv-muted uppercase">
                  Factor breakdown
                </summary>
                <ul className="mt-3 space-y-4">
                  {assessment.factors.map((factor) => (
                    <li key={factor.name}>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                        <span className="font-medium text-fv-ink">
                          {factor.name}
                        </span>
                        <span className="text-fv-muted">
                          {factor.available
                            ? `${factor.points} of ${factor.maxPoints} points`
                            : "Not measured"}
                        </span>
                      </div>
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
                      <p className="mt-1 text-xs leading-5 text-fv-muted">
                        {factor.detail}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>

              <div>
                <h3 className="text-xs font-medium tracking-widest text-fv-muted uppercase">
                  What would move the score
                </h3>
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
                        <span className="text-fv-ink">{suggestion.action}</span>
                        <span className="text-xs font-medium text-fv-ink">
                          +{suggestion.pointsGain} points
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-fv-hairline pt-4">
                {aiStatusError && (
                  <p
                    role="note"
                    className="mb-3 rounded-lg border border-fv-hairline bg-fv-canvas px-3 py-2 text-sm text-fv-muted"
                  >
                    Couldn&rsquo;t check whether AI is set up. The status check
                    itself failed. An explanation may still show your numbers
                    without the narrative; try it and see.
                  </p>
                )}
                {aiStatus !== null && !aiStatus.ready && (
                  <p
                    role="note"
                    className="mb-3 rounded-lg border border-fv-hairline bg-fv-canvas px-3 py-2 text-sm text-fv-muted"
                  >
                    {aiStatus.reason ??
                      "AI explanations aren't set up yet, so answers show your numbers without the narrative for now."}
                  </p>
                )}
                <FvVoltButton onClick={explain} disabled={explaining}>
                  {explaining ? "Explaining…" : "Explain my score"}
                </FvVoltButton>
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
                              <h4 className="text-xs font-medium tracking-widest text-fv-muted uppercase">
                                Evidence
                              </h4>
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
                            <span className="font-mono">
                              {explanation.model}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
