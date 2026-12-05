import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const { HealthScoreCard, HealthScoreSection } =
  await import("../app/(module-two)/market/portfolio-health.tsx");
const { SimulatorSection } =
  await import("../app/(module-two)/market/portfolio-simulator.tsx");

const render = (element) => renderToString(element).replaceAll("<!-- -->", "");

const healthyScore = {
  score: 82.5,
  components: [
    {
      key: "diversification",
      label: "Diversification",
      score: 30,
      max: 30,
      explanation: "5 priced holdings across 5 sectors.",
      neutral: false,
    },
    {
      key: "concentration",
      label: "Concentration",
      score: 25,
      max: 25,
      explanation: "Largest holding is 20.0% of priced value.",
      neutral: false,
    },
    {
      key: "volatility",
      label: "Volatility",
      score: 17.5,
      max: 25,
      explanation: "Annualised volatility 18.0% over the last year.",
      neutral: false,
    },
    {
      key: "goals",
      label: "Goal alignment",
      score: 10,
      max: 20,
      explanation: "No goals set — scored neutrally, not as unaligned.",
      neutral: true,
    },
  ],
  holdingsCount: 5,
  pricedHoldings: 5,
  goalsCount: 0,
  asOf: "2026-12-05T06:00:00.000Z",
  message: null,
};

test("health card shows the score, band, and per-component breakdown", () => {
  const html = render(createElement(HealthScoreCard, { health: healthyScore }));
  assert.match(html, /Portfolio health score/);
  assert.match(html, /82\.5/);
  assert.match(html, /Healthy/);
  for (const component of healthyScore.components) {
    assert.ok(html.includes(component.label), component.label);
    assert.ok(html.includes(component.explanation), component.explanation);
  }
  // The neutral component is labelled as such.
  assert.match(html, /Goal alignment \(neutral\)/);
});

test("health card shows the honest empty state with no priced holdings", () => {
  const html = render(
    createElement(HealthScoreCard, {
      health: {
        score: null,
        components: [],
        holdingsCount: 0,
        pricedHoldings: 0,
        goalsCount: 0,
        asOf: null,
        message: "Add a holding to see your health score.",
      },
    }),
  );
  assert.match(html, /Add a holding to see your health score\./);
});

test("health section tells guests to sign in instead of fetching", () => {
  const html = render(createElement(HealthScoreSection, { isGuest: true }));
  assert.match(html, /Sign in to see your portfolio health score/);
});

test("simulator labels itself a projection, never a prediction", () => {
  const html = render(
    createElement(SimulatorSection, { startingValue: 100000 }),
  );
  assert.match(html, /Projection — based on your inputs, not a prediction/);
  assert.match(html, /₹1,00,000/);
  // Base case at 10% for 10 years, no contributions (monthly
  // compounding: 100000 × (1 + 0.10/12)^120 = ₹2,70,704).
  assert.match(html, /₹2,70,704/);
});

test("simulator shows the honest no-total state without a starting value", () => {
  const html = render(createElement(SimulatorSection, { startingValue: null }));
  assert.match(html, /needs one comparable portfolio total/);
  // The projection label is always present; the starting-value note
  // is what changes — no projected figures are shown.
  assert.doesNotMatch(html, /Base case/);
});
