// Market Mood Index — the web formula mirror, the gauge render, and
// the page order (gauge first on the market overview). Render tests
// use renderToString, so anything that only appears after a client
// fetch is covered by the source-level agreement checks below plus
// the live walkthrough — never by a faked number.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const { computeMood, isMarketMoodResponse, labelForScore, MOOD_METHOD } =
  await import("../lib/market-mood.ts");
const backend = await import("../../backend/src/market/market.mood.ts");
const { MoodGauge, moodDisplayLabel } =
  await import("../app/(module-two)/market/mood-gauge.tsx");

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

/** Deterministic daily closes: constant drift plus a repeating noise pattern. */
function closes(count, start, dailyReturn, noise = []) {
  const out = [];
  let price = start;
  for (let i = 0; i < count; i++) {
    out.push(price);
    const extra = noise.length ? noise[i % noise.length] : 0;
    price *= 1 + dailyReturn + extra;
  }
  return out;
}

const neutralInputs = {
  niftyCloses: closes(250, 24000, 0),
  advancing: 25,
  declining: 25,
  vix: 18,
  nearHigh: 5,
  nearLow: 5,
  asOf: "2026-12-04",
};

function moodResponse(inputs = neutralInputs, overrides = {}) {
  return {
    source: "Yahoo Finance",
    fetchedAt: new Date().toISOString(),
    stale: false,
    ...computeMood(inputs),
    ...overrides,
  };
}

test("computeMood matches the backend formula on the same inputs", () => {
  assert.equal(MOOD_METHOD, backend.MOOD_METHOD);
  assert.deepEqual(
    computeMood(neutralInputs),
    backend.computeMood(neutralInputs),
  );
  assert.deepEqual(
    computeMood({
      niftyCloses: closes(250, 20000, 0.01),
      advancing: 50,
      declining: 0,
      vix: 10,
      nearHigh: 10,
      nearLow: 0,
      asOf: "2026-12-04",
    }),
    backend.computeMood({
      niftyCloses: closes(250, 20000, 0.01),
      advancing: 50,
      declining: 0,
      vix: 10,
      nearHigh: 10,
      nearLow: 0,
      asOf: "2026-12-04",
    }),
  );
});

test("labelForScore reads the bands at their exact boundaries", () => {
  assert.equal(labelForScore(0), "extreme-fear");
  assert.equal(labelForScore(24.9), "extreme-fear");
  assert.equal(labelForScore(25), "fear");
  assert.equal(labelForScore(44.9), "fear");
  assert.equal(labelForScore(45), "neutral");
  assert.equal(labelForScore(54.9), "neutral");
  assert.equal(labelForScore(55), "greed");
  assert.equal(labelForScore(74.9), "greed");
  assert.equal(labelForScore(75), "extreme-greed");
  assert.equal(labelForScore(100), "extreme-greed");
});

test("computeMood scores a flat market neutral and a rally extreme greed", () => {
  // Momentum 50, breadth 50, VIX 18 → 55, extremes 50:
  // 0.3×50 + 0.3×50 + 0.2×55 + 0.2×50 = 51.
  const neutral = computeMood(neutralInputs);
  assert.equal(neutral.available, true);
  assert.equal(neutral.score, 51);
  assert.equal(neutral.label, "neutral");

  const rally = computeMood({
    niftyCloses: closes(250, 20000, 0.01),
    advancing: 50,
    declining: 0,
    vix: 10,
    nearHigh: 10,
    nearLow: 0,
    asOf: "2026-12-04",
  });
  assert.equal(rally.score, 99);
  assert.equal(rally.label, "extreme-greed");
});

test("computeMood flags an unavailable component neutral 50, never hidden", () => {
  const result = computeMood({
    ...neutralInputs,
    vix: null,
    nearHigh: 0,
    nearLow: 0,
  });
  assert.equal(result.available, true);
  assert.equal(result.score, 50);
  assert.equal(result.components.volatility.available, false);
  assert.equal(result.components.volatility.score, 50);
  assert.match(result.components.volatility.reason, /India VIX/);
});

test("computeMood is unavailable with no data at all, never a fake 50", () => {
  const result = computeMood({
    niftyCloses: [],
    advancing: 0,
    declining: 0,
    vix: null,
    nearHigh: 0,
    nearLow: 0,
  });
  assert.equal(result.available, false);
  assert.equal(result.score, null);
  assert.equal(result.label, null);
});

test("isMarketMoodResponse accepts the backend shape and rejects junk", () => {
  assert.equal(isMarketMoodResponse(moodResponse()), true);
  assert.equal(isMarketMoodResponse({ available: true }), false);
  assert.equal(
    isMarketMoodResponse({ ...moodResponse(), label: "moon" }),
    false,
  );
  assert.equal(
    isMarketMoodResponse({ ...moodResponse(), score: "high" }),
    false,
  );
  assert.equal(
    isMarketMoodResponse({
      ...moodResponse(),
      components: { ...moodResponse().components, momentum: { score: 50 } },
    }),
    false,
  );
});

test("moodDisplayLabel reads the four display zones at their boundaries", () => {
  assert.equal(moodDisplayLabel(0).label, "Extreme Fear");
  assert.equal(moodDisplayLabel(24.9).label, "Extreme Fear");
  assert.equal(moodDisplayLabel(25).label, "Fear");
  assert.equal(moodDisplayLabel(49.9).label, "Fear");
  assert.equal(moodDisplayLabel(50).label, "Greed");
  assert.equal(moodDisplayLabel(74.9).label, "Greed");
  assert.equal(moodDisplayLabel(75).label, "Extreme Greed");
  assert.equal(moodDisplayLabel(100).label, "Extreme Greed");
});

test("MoodGauge renders the four-zone dial without the removed copy", () => {
  const html = render(
    createElement(MoodGauge, {
      mood: moodResponse(),
      loading: false,
      error: "",
      onRefresh: () => {},
    }),
  );
  assert.match(html, /Market Mood Index/);
  // Score 51 sits in the Greed zone of the four-zone dial; the
  // five-band "Neutral" label never reaches the UI.
  assert.match(html, /51\.0/);
  assert.match(html, /Greed/);
  assert.doesNotMatch(html, /Neutral/);
  for (const zone of ["Extreme Fear", "Fear", "Greed", "Extreme Greed"]) {
    assert.match(html, new RegExp(zone));
  }
  // Refresh is an icon button, not a text button.
  assert.match(html, /aria-label="Refresh"/);
  assert.doesNotMatch(html, />Refresh</);
  // Removed 9 Dec 2026: subtitle, factor breakdown, method block,
  // footer/demo notice.
  assert.doesNotMatch(html, /fear-and-greed read/);
  assert.doesNotMatch(html, /Momentum|Breadth|Volatility|52-week extremes/);
  assert.doesNotMatch(html, /How it/);
  assert.doesNotMatch(html, /Source: Yahoo Finance\./);
  assert.doesNotMatch(html, /Guest demo/);
});

test("MoodGauge renders the extreme-greed read with its blurb", () => {
  const html = render(
    createElement(MoodGauge, {
      mood: moodResponse({
        niftyCloses: closes(250, 20000, 0.01),
        advancing: 50,
        declining: 0,
        vix: 10,
        nearHigh: 10,
        nearLow: 0,
        asOf: "2026-12-04",
      }),
      loading: false,
      error: "",
      onRefresh: () => {},
    }),
  );
  assert.match(html, /99\.0/);
  assert.match(html, /Extreme Greed/);
  assert.match(html, /Euphoria is running the market/);
});

test("MoodGauge shows the honest empty state when unavailable", () => {
  const html = render(
    createElement(MoodGauge, {
      mood: {
        source: "Yahoo Finance",
        fetchedAt: new Date().toISOString(),
        stale: false,
        ...computeMood({
          niftyCloses: [],
          advancing: 0,
          declining: 0,
          vix: null,
          nearHigh: 0,
          nearLow: 0,
        }),
      },
      loading: false,
      error: "",
      onRefresh: () => {},
    }),
  );
  assert.match(
    html,
    /Market mood unavailable — market data could not be loaded\./,
  );
  assert.doesNotMatch(html, /Extreme Greed|Extreme Fear/);
});

test("MoodGauge shows the same empty state on a fetch error", () => {
  const html = render(
    createElement(MoodGauge, {
      mood: null,
      loading: false,
      error: "Unable to load market data.",
      onRefresh: () => {},
    }),
  );
  assert.match(
    html,
    /Market mood unavailable — market data could not be loaded\./,
  );
});

test("MoodGauge renders the guest demo read without a demo footer", () => {
  const html = render(
    createElement(MoodGauge, {
      mood: moodResponse(neutralInputs, { source: "Guest demo", demo: true }),
      loading: false,
      error: "",
      onRefresh: () => {},
    }),
  );
  assert.match(html, /51\.0/);
  assert.doesNotMatch(html, /Guest demo/);
});

test("MoodGauge renders its loading state", () => {
  const html = render(
    createElement(MoodGauge, {
      mood: null,
      loading: true,
      error: "",
      onRefresh: () => {},
    }),
  );
  assert.match(html, /Loading market mood…/);
});

test("market overview renders the mood gauge first, above the benchmarks", () => {
  const source = readSource("app/(module-two)/market/market.tsx");
  const gauge = source.indexOf("<MoodGauge");
  const benchmarks = source.indexOf("<Benchmarks");
  assert.ok(gauge > 0, "MoodGauge is rendered on the market overview");
  assert.ok(gauge < benchmarks, "gauge renders before the benchmarks band");
  // Removed 9 Dec 2026: market status line and Market regime section.
  assert.doesNotMatch(source, /MarketStatusPill/);
  assert.doesNotMatch(source, /RegimePanel/);
});
