"use client";

import { useCallback, useEffect, useState } from "react";
import {
  isReadinessResult,
  type ReadinessAssessment,
  type ReadinessResult,
} from "./readiness.ts";
import { useSyncedRefresh } from "./activity-sync.ts";
import {
  activityError,
  activityRequest,
} from "../app/(module-one)/dashboard/use-activity.ts";

/**
 * The single source of truth for the readiness score (item 34).
 *
 * The dashboard used to show TWO different /100 numbers for the same
 * user: the full deterministic score (84) and a rescaled cash-flow
 * sub-score (79) labelled "Financial health score". Both surfaces —
 * the dashboard card and the /readiness page — now read the score
 * through `displayReadiness`, which returns the ONE score from the
 * deterministic formula (`assessment.score`), plus its as-of
 * timestamp. The cash-flow subtotal still exists, but only as raw
 * points (`foundationsPoints`), never as a second /100 number.
 */

export type ReadinessDisplay = {
  /** The one score, out of 100, from the deterministic formula. */
  score: number;
  band: ReadinessAssessment["band"];
  scale: 100;
  /** Sum of the available factors' weights (100 when all measured). */
  maxScore: number;
  /** ISO timestamp of the prices behind the score, or null. */
  asOf: string | null;
  /** Human-readable as-of label, e.g. "As of 30 Nov 2026, 2:54 PM IST". */
  asOfLabel: string;
  stale: boolean;
};

export function formatReadinessAsOf(asOf: string | null): string {
  if (!asOf) return "As of today";
  const date = new Date(asOf);
  if (Number.isNaN(date.getTime())) return "As of today";
  return `As of ${date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })}, ${date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  })} IST`;
}

export function displayReadiness(
  assessment: ReadinessAssessment,
): ReadinessDisplay {
  return {
    score: assessment.score,
    band: assessment.band,
    scale: 100,
    maxScore: assessment.maxScore,
    asOf: assessment.asOf,
    asOfLabel: formatReadinessAsOf(assessment.asOf),
    stale: assessment.stale,
  };
}

/**
 * The cash-flow foundations (emergency fund, debt-to-income, monthly
 * surplus) as raw points out of their combined weight — deliberately
 * NOT rescaled to /100, so it can never be mistaken for the score.
 */
export function foundationsPoints(assessment: ReadinessAssessment): {
  earned: number;
  max: number;
  measured: number;
} {
  const metrics = new Set([
    "emergencyFundMonths",
    "debtToIncomeRatio",
    "surplusRatePercent",
  ]);
  const factors = assessment.factors.filter((factor) =>
    metrics.has(factor.metric),
  );
  const measured = factors.filter((factor) => factor.available);
  const round1 = (value: number) => Math.round(value * 10) / 10;
  return {
    earned: round1(measured.reduce((sum, factor) => sum + factor.points, 0)),
    max: factors.reduce((sum, factor) => sum + factor.maxPoints, 0),
    measured: measured.length,
  };
}

// --- "What moves the score" simulator (item 74) -------------------------
// The same linear formulas as the backend
// (apps/backend/src/readiness/readiness.formula.ts), re-implemented for
// the browser so sliders recompute live without a round trip. Only the
// three user-controllable factors are recomputed; the other factors
// keep the points the backend measured. The total is rescaled over the
// available factors exactly like the backend does.

const round1 = (value: number) => Math.round(value * 10) / 10;
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export type ReadinessSimulationInput = {
  /** Monthly surplus in ₹ (income − expenses). */
  surplus?: number;
  /** Emergency fund cover in months (0–6+). */
  emergencyMonths?: number;
  /** Largest holding's weight as a percent of the portfolio (0–100). */
  largestHoldingWeightPercent?: number;
};

export type ReadinessSimulation = {
  score: number;
  band: ReadinessAssessment["band"];
  /** Simulated score minus the current score. */
  delta: number;
  /** Points per factor under the simulation, by factor name. */
  factorPoints: Record<string, number>;
};

export function simulateReadiness(
  assessment: ReadinessAssessment,
  overrides: ReadinessSimulationInput,
): ReadinessSimulation {
  const monthlyIncome = assessment.context.monthlyIncome;
  const factorPoints: Record<string, number> = {};
  for (const factor of assessment.factors) {
    if (!factor.available) continue;
    let points = factor.points;
    if (
      factor.metric === "emergencyFundMonths" &&
      overrides.emergencyMonths !== undefined
    ) {
      points = round1(25 * Math.min(overrides.emergencyMonths / 6, 1));
    } else if (
      factor.metric === "surplusRatePercent" &&
      overrides.surplus !== undefined &&
      monthlyIncome > 0
    ) {
      const rate = overrides.surplus / monthlyIncome;
      points = round1(25 * clamp(rate / 0.3, 0, 1));
    } else if (
      factor.metric === "largestHoldingWeightPercent" &&
      overrides.largestHoldingWeightPercent !== undefined
    ) {
      const weight = overrides.largestHoldingWeightPercent / 100;
      points = round1(15 * clamp((1 - weight) / (1 - 0.2), 0, 1));
    }
    factorPoints[factor.name] = points;
  }
  const maxScore = assessment.maxScore;
  const earned = Object.values(factorPoints).reduce(
    (sum, points) => sum + points,
    0,
  );
  const score =
    maxScore > 0 ? Math.round((earned / maxScore) * 100) : assessment.score;
  const band = score <= 39 ? "Not ready" : score <= 69 ? "Building" : "Ready";
  return { score, band, delta: score - assessment.score, factorPoints };
}

export type ReadinessSimulatorDefaults = {
  /** Monthly surplus in ₹ (income − planned expenses). */
  surplus: number;
  /** Emergency fund cover in months (0–6+). */
  emergencyMonths: number;
  /** Largest holding's weight as a percent of the portfolio (0–100). */
  largestHoldingWeightPercent: number;
};

/**
 * The ONE set of simulator starting values (L5): today's measured
 * figures from the assessment — the same inputs the dashboard card's
 * foundations box reads. Both surfaces start from these defaults, so
 * the dashboard and the readiness page can never simulate from
 * different numbers again. Null assessment → the zeroed fallbacks
 * (no surplus, no cover, fully concentrated), never invented values.
 */
export function readinessSimulatorDefaults(
  assessment: ReadinessAssessment | null,
): ReadinessSimulatorDefaults {
  const surplusFactor = assessment?.factors.find(
    (factor) => factor.metric === "surplusRatePercent",
  );
  const emergencyFactor = assessment?.factors.find(
    (factor) => factor.metric === "emergencyFundMonths",
  );
  const concentrationFactor = assessment?.factors.find(
    (factor) => factor.metric === "largestHoldingWeightPercent",
  );
  return {
    surplus: surplusFactor?.surplus ?? 0,
    emergencyMonths: emergencyFactor?.months ?? 0,
    largestHoldingWeightPercent:
      concentrationFactor?.largestHoldingWeightPercent ?? 100,
  };
}

/**
 * Shared readiness fetch: one request, one validated result, used by
 * both the dashboard card and the /readiness page, so the two surfaces
 * cannot drift apart (item 34).
 */
export function useReadiness() {
  const [result, setResult] = useState<ReadinessResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useSyncedRefresh(["readiness", "dashboard"], () =>
    setRevision((value) => value + 1),
  );

  useEffect(() => {
    let active = true;
    activityRequest<unknown>("/api/readiness")
      .then((data) => {
        if (!active) return;
        if (!isReadinessResult(data)) {
          throw new Error(
            "The readiness service returned an unexpected response. Please try again.",
          );
        }
        setResult(data);
        setError("");
      })
      .catch((caught: unknown) => {
        if (active) setError(activityError(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  const retry = useCallback(() => {
    setLoading(true);
    setError("");
    setRevision((value) => value + 1);
  }, []);

  return { result, loading, error, retry };
}
