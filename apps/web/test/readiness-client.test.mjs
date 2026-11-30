import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";
import {
  displayReadiness,
  formatReadinessAsOf,
  foundationsPoints,
  readinessSimulatorDefaults,
  simulateReadiness,
} from "../lib/readiness-client.ts";

// Fixture assessment: factor points sum to 81.1, so the deterministic
// score is 81. The old cash-flow sub-score rescaled to /100 was 79 —
// the second number item 34 removes.
const assessment = {
  available: true,
  score: 81,
  band: "Ready",
  scale: 100,
  maxScore: 100,
  factors: [
    {
      name: "Emergency fund",
      metric: "emergencyFundMonths",
      points: 18.8,
      maxPoints: 25,
      available: true,
      detail: "Covers 3-6 months.",
      months: 4.5,
      monthsLabel: "3-6 months",
    },
    {
      name: "Debt-to-income",
      metric: "debtToIncomeRatio",
      points: 20,
      maxPoints: 20,
      available: true,
      detail: "No debt.",
      debtToIncomeRatio: 0,
      totalDebt: 0,
      annualIncome: 1080000,
    },
    {
      name: "Monthly surplus",
      metric: "surplusRatePercent",
      points: 16.4,
      maxPoints: 25,
      available: true,
      detail: "Surplus 19.7% of income.",
      surplus: 17750,
      surplusRatePercent: 19.7,
      monthlyIncome: 90000,
    },
    {
      name: "Portfolio concentration",
      metric: "largestHoldingWeightPercent",
      points: 13.4,
      maxPoints: 15,
      available: true,
      detail: "Largest holding 28.5%.",
      largestHoldingSymbol: "HDFCBANK.NS",
      largestHoldingWeightPercent: 28.5,
      holdingsCount: 5,
    },
    {
      name: "Portfolio volatility",
      metric: "volatilityPercent",
      points: 12.5,
      maxPoints: 15,
      available: true,
      detail: "Volatility 22.5%.",
      volatilityPercent: 22.5,
      holdingsWithHistory: 5,
    },
  ],
  suggestions: [
    {
      factor: "Monthly surplus",
      action:
        "Raising your monthly surplus to ₹27,000 (30% of income) would add 8.6 points.",
      pointsGain: 8.6,
      targetSurplus: 27000,
      targetRatePercent: 30,
    },
  ],
  context: {
    monthlyIncome: 90000,
    monthlySurplus: 17750,
    surplusRatePercent: 19.7,
    totalDebt: 0,
    debtToIncomeRatio: 0,
    totalPortfolioValue: 129700,
    holdingsCount: 5,
    pricedHoldingsCount: 5,
    largestHolding: { symbol: "HDFCBANK.NS", weightPercent: 28.5 },
    volatilityPercent: 22.5,
  },
  stale: false,
  asOf: "2026-11-30T09:24:00.000Z",
};

test("displayReadiness returns the one deterministic score", () => {
  const display = displayReadiness(assessment);
  assert.equal(display.score, 81);
  assert.equal(display.scale, 100);
  assert.equal(display.band, "Ready");
  assert.equal(display.maxScore, 100);
  assert.equal(display.asOf, "2026-11-30T09:24:00.000Z");
  assert.match(display.asOfLabel, /As of 30 Nov 2026/);
});

test("foundationsPoints is raw points, never a second /100 score", () => {
  const foundations = foundationsPoints(assessment);
  // 18.8 + 20 + 16.4 = 55.2 of 70 points — deliberately NOT 79/100.
  assert.equal(foundations.earned, 55.2);
  assert.equal(foundations.max, 70);
  assert.equal(foundations.measured, 3);
  assert.ok(!("score" in foundations));
});

test("formatReadinessAsOf falls back honestly when there is no timestamp", () => {
  assert.equal(formatReadinessAsOf(null), "As of today");
  assert.equal(formatReadinessAsOf("not-a-date"), "As of today");
});

test("simulateReadiness with no overrides reproduces the current score", () => {
  const simulated = simulateReadiness(assessment, {});
  assert.equal(simulated.score, 81);
  assert.equal(simulated.delta, 0);
});

test("simulateReadiness recomputes the surplus slider with the backend formula", () => {
  // Surplus ₹27,000 of ₹90,000 income = 30% → full 25 points (was 16.4).
  const simulated = simulateReadiness(assessment, { surplus: 27000 });
  assert.equal(simulated.factorPoints["Monthly surplus"], 25);
  // Earned 81.1 − 16.4 + 25 = 89.7 → score 90.
  assert.equal(simulated.score, 90);
  assert.equal(simulated.delta, 9);
});

test("simulateReadiness recomputes emergency months and concentration", () => {
  const funded = simulateReadiness(assessment, { emergencyMonths: 6 });
  assert.equal(funded.factorPoints["Emergency fund"], 25);
  assert.ok(funded.score > 81);
  const spread = simulateReadiness(assessment, {
    largestHoldingWeightPercent: 20,
  });
  assert.equal(spread.factorPoints["Portfolio concentration"], 15);
  assert.ok(spread.score > 81);
  const worse = simulateReadiness(assessment, {
    surplus: 0,
    emergencyMonths: 0,
    largestHoldingWeightPercent: 100,
  });
  assert.ok(worse.score < 81);
  assert.ok(worse.delta < 0);
});

test("readinessSimulatorDefaults returns today's measured figures (L5)", () => {
  const defaults = readinessSimulatorDefaults(assessment);
  assert.deepEqual(defaults, {
    surplus: 17750,
    emergencyMonths: 4.5,
    largestHoldingWeightPercent: 28.5,
  });
  // Simulating from the shared defaults reproduces today's score.
  const simulated = simulateReadiness(assessment, defaults);
  assert.equal(simulated.score, 81);
  assert.equal(simulated.delta, 0);
  // No assessment → the zeroed fallbacks, never invented values.
  assert.deepEqual(readinessSimulatorDefaults(null), {
    surplus: 0,
    emergencyMonths: 0,
    largestHoldingWeightPercent: 100,
  });
});

// Phase 1 (L5): the dashboard card no longer rescales the foundations
// to a second /100 number — it reads the same foundationsPoints the
// readiness page's simulator defaults come from, and the readiness
// page starts its simulator from the shared default object.
test("dashboard card shows the foundations as raw points; readiness page simulates from the shared defaults", () => {
  const root = path.dirname(fileURLToPath(import.meta.url));
  const card = readFileSync(
    path.join(root, "../app/(module-one)/dashboard/readiness-card.tsx"),
    "utf8",
  );
  const page = readFileSync(
    path.join(root, "../app/readiness/readiness-view.tsx"),
    "utf8",
  );
  assert.ok(
    page.includes("displayReadiness"),
    "readiness page must render through displayReadiness",
  );
  assert.ok(
    page.includes("useReadiness"),
    "readiness page must fetch through the shared useReadiness hook",
  );
  assert.ok(
    page.includes("readinessSimulatorDefaults"),
    "readiness page must start the simulator from the shared defaults",
  );
  assert.ok(
    card.includes("foundationsPoints"),
    "dashboard card must read the foundations through the shared helper",
  );
  assert.ok(
    !card.includes("Financial health score"),
    "the second /100 health score box is gone",
  );
  assert.ok(
    !card.includes("healthScore"),
    "no rescaled health score computation may remain in the card",
  );
  assert.ok(
    !card.includes("displayReadiness"),
    "dashboard card keeps its own fetch and must not use the revamp displayReadiness selector",
  );
});
