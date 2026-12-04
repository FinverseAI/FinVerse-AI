// Groww Phase 1 (P0) — stock page: G1 analyst view, G4 fundamentals
// completion, G12 Set alert button, G26 company facts. Source-level
// agreement checks (the repo's established pattern): the page renders
// from the new `fundamentals` fields, never invents numbers, and keeps
// the derived-EPS wording only in the null fallback.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const profile = readSource(
  "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
);
const marketLib = readSource("lib/market.ts");
const alertsPage = readSource("app/(module-two)/market/alerts-page.tsx");

const occurrences = (source, needle) => source.split(needle).length - 1;

test("G1: analyst placeholder is gone; targets, consensus and honest empty state render", () => {
  assert.ok(
    !profile.includes(
      "No analyst price target, upside, or Buy / Hold / Sell counts are",
    ),
    "old analyst placeholder text must be gone",
  );
  assert.ok(
    profile.includes("No analyst data from Yahoo for this stock"),
    "honest empty state for symbols without Yahoo analyst coverage",
  );
  for (const label of ["Low target", "Median target", "High target"]) {
    assert.ok(profile.includes(label), `target strip shows ${label}`);
  }
  assert.ok(
    /implied upside to the\s+median target/.test(profile),
    "median-target upside line renders",
  );
  assert.ok(
    profile.includes("targetMedianPrice"),
    "median target read from fundamentals",
  );
  for (const label of ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"]) {
    assert.ok(profile.includes(label), `consensus bar lists ${label}`);
  }
  assert.ok(
    profile.includes("recommendationTrend"),
    "consensus distribution read from recommendationTrend",
  );
  assert.ok(
    profile.includes("on a 1–5 scale"),
    "verdict line states the recommendation mean scale",
  );
  assert.ok(
    profile.includes("numberOfAnalystOpinions"),
    "analyst count shown in the verdict line",
  );
  assert.ok(
    profile.includes("Latest recommendation period:"),
    "consensus is dated from the trend period",
  );
  // No bar of zeros: the consensus bar only renders when the latest
  // trend entry has at least one opinion.
  assert.ok(
    profile.includes("analystTrendTotal > 0"),
    "consensus bar gated on a non-zero trend total",
  );
});

test("G4: real trailing EPS replaces the derived cell; derived wording is fallback-only", () => {
  assert.ok(
    profile.includes("fundamentals.trailingEps"),
    "fact grid reads real trailingEps",
  );
  assert.equal(
    occurrences(profile, "Price ÷ trailing P/E — derived, not reported"),
    1,
    "derived-EPS label appears exactly once — in the fallback branch only",
  );
  assert.ok(
    profile.includes("trailingEps != null ?"),
    "real EPS renders when present; the derived computation is the else branch",
  );
  assert.ok(
    profile.includes(
      "Reported earnings per share over the last twelve months.",
    ),
    "real EPS cell drops the derived wording",
  );
});

test("G4: PEG, 50D, 200D and P/S rows exist in the fact grid and the Fundamentals panel", () => {
  for (const field of [
    "pegRatio",
    "fiftyDayAverage",
    "twoHundredDayAverage",
    "priceToSalesTrailing12Months",
    "forwardEps",
  ]) {
    assert.ok(
      profile.includes(field),
      `stock page reads fundamentals.${field}`,
    );
  }
  for (const label of [
    "PEG",
    "50-day average",
    "200-day average",
    "Price / sales",
  ]) {
    assert.ok(
      occurrences(profile, label) >= 2,
      `${label} appears in both the fact grid and the Fundamentals panel`,
    );
  }
  // Forward EPS is a Fundamentals-panel field only (the fact grid
  // carries trailing EPS); it still needs to exist exactly there.
  assert.ok(
    occurrences(profile, "Forward EPS") >= 1,
    "Forward EPS appears in the Fundamentals panel",
  );
  assert.ok(
    profile.includes("vs 50D") && profile.includes("vs 200D"),
    "price-vs-average percentages shown next to the moving averages",
  );
});

test("G12: Set alert button deep-links to the alerts page with the encoded symbol", () => {
  assert.ok(profile.includes("Set alert"), "header has a Set alert button");
  assert.ok(
    profile.includes("/market/alerts?symbol=${encodedSymbol}"),
    "Set alert links to /market/alerts?symbol=<URL-encoded symbol>",
  );
  assert.ok(
    alertsPage.includes('searchParams.get("symbol")'),
    "alerts page honours ?symbol= via initialSymbol",
  );
});

test("G26: CEO and Employees rows exist; no founded-year row is invented", () => {
  assert.ok(profile.includes("ceoName"), "fact grid reads ceoName");
  assert.ok(
    profile.includes("fullTimeEmployees"),
    "fact grid reads fullTimeEmployees",
  );
  assert.ok(
    profile.includes("<dt>CEO</dt>") ||
      profile.includes('"CEO"') ||
      profile.includes(">CEO<"),
    "CEO row renders in the fact grid",
  );
  assert.ok(profile.includes("Employees"), "Employees row renders");
  assert.ok(
    !/founded/i.test(profile),
    "no founded-year row — Yahoo has no founded year, so none is invented",
  );
});

test("lib/market.ts: MarketProfile.fundamentals declares every new field nullable, MarketQuote carries marketCap", () => {
  const nullableNumber = (field) =>
    new RegExp(`${field}\\?: number \\| null`).test(marketLib);
  const nullableString = (field) =>
    new RegExp(`${field}\\?: string \\| null`).test(marketLib);
  for (const field of [
    "targetMeanPrice",
    "targetMedianPrice",
    "targetHighPrice",
    "targetLowPrice",
    "recommendationMean",
    "numberOfAnalystOpinions",
    "trailingEps",
    "forwardEps",
    "pegRatio",
    "fiftyDayAverage",
    "twoHundredDayAverage",
    "priceToSalesTrailing12Months",
    "fullTimeEmployees",
  ]) {
    assert.ok(nullableNumber(field), `${field} is declared ?: number | null`);
  }
  assert.ok(
    nullableString("recommendationKey"),
    "recommendationKey is declared ?: string | null",
  );
  assert.ok(nullableString("ceoName"), "ceoName is declared ?: string | null");
  assert.ok(
    /recommendationTrend\?: RecommendationTrendEntry\[\] \| null/.test(
      marketLib,
    ),
    "recommendationTrend is declared optional + nullable",
  );
  assert.ok(
    /marketCap\?: number \| null/.test(marketLib),
    "MarketQuote carries marketCap?: number | null for the overview worker",
  );
  // Optional (not required) so the guest fixtures in lib/guest.ts keep
  // compiling untouched.
  assert.ok(
    !/^\s*targetMedianPrice: number \| null/m.test(marketLib),
    "new fundamentals fields must be optional, never required",
  );
});
