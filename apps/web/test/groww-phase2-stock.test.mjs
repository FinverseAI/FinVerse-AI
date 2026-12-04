// Groww Phase 2 (P0 core) — stock page: G2 financials + G14 earnings
// surprise. Source-level agreement checks (the repo's established
// pattern) plus a runtime check of the beat/miss counter against the
// backend contract shape: the page renders from the new `financials`
// response, never invents numbers, and keeps honest empty states when
// Yahoo reports nothing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { countSurpriseBeats } from "../lib/market.ts";
import { stubUser } from "./fixtures.mjs";

await register("./tsx-loader.mjs", import.meta.url);

const { ToastProvider } = await import("../lib/toast.tsx");
const StockProfile = (
  await import("../app/(module-two)/market/stock/[symbol]/stock-profile.tsx")
).default;

const render = (element) => renderToString(element);

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const profile = readSource(
  "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
);
const marketLib = readSource("lib/market.ts");
const marketCss = readSource("app/(module-two)/market/market.css");
const forwarder = readSource("app/api/market/financials/[symbol]/route.ts");

test("G2: Financials section exists, is numbered 05, and sits inside the research grid after Analyst view", () => {
  assert.match(
    profile,
    /<strong>05<\/strong>\s*<span>Financials<\/span>/,
    "Financials section is numbered 05",
  );
  assert.match(
    profile,
    /<strong>06<\/strong>\s*<span>News<\/span>/,
    "News is renumbered 05 → 06",
  );
  assert.match(
    profile,
    /<strong>07<\/strong>\s*<span>Filings &amp; events<\/span>/,
    "Filings & events is renumbered 06 → 07",
  );
  assert.doesNotMatch(
    profile,
    /<strong>05<\/strong>\s*<span>News<\/span>/,
    "News no longer carries the 05 number",
  );
  assert.doesNotMatch(
    profile,
    /<strong>06<\/strong>\s*<span>Filings &amp; events<\/span>/,
    "Filings no longer carries the 06 number",
  );
  // Inside .stock-research-grid, before the tab-conditional overview
  // content — so it renders on every tab, like sections 01–04.
  const gridAt = profile.indexOf('className="stock-research-grid');
  const financialsAt = profile.indexOf('aria-label="Financials"');
  const overviewAt = profile.indexOf('{tab === "overview"');
  assert.ok(
    gridAt !== -1 && financialsAt > gridAt && financialsAt < overviewAt,
    "Financials panel is the first child of .stock-research-grid",
  );
  assert.ok(
    profile.includes('className="dash-panel stock-research-wide"'),
    "Financials panel spans the grid like Fundamentals",
  );
  assert.ok(
    profile.includes(`/api/market/financials/${"${encodedSymbol}"}`),
    "page fetches /api/market/financials/:symbol",
  );
});

test("G2: forwarder route exists and points at the backend financials endpoint", () => {
  assert.ok(
    forwarder.includes("forwardApiRequest"),
    "forwarder uses the shared forwardApiRequest helper",
  );
  assert.ok(
    forwarder.includes("/api/market/financials/${encodeURIComponent(symbol)}"),
    "forwarder calls GET /api/market/financials/:symbol on the backend",
  );
  assert.ok(
    !forwarder.includes("guestMarket"),
    "no guest fixture — financials are live Yahoo data only, never invented demo figures",
  );
});

test("G2: revenue bars + net-profit line chart, Quarterly/Annual toggle, results table", () => {
  assert.ok(
    profile.includes("FinancialsChart"),
    "hand-rolled SVG chart component renders the results",
  );
  assert.ok(
    profile.includes("Revenue bars and net profit line"),
    "chart carries an accessible description, not a silent picture",
  );
  for (const label of [
    "Quarterly",
    "Annual",
    "Last 4 quarters",
    "Last 4 fiscal years",
  ]) {
    assert.ok(profile.includes(label), `toggle/period copy shows ${label}`);
  }
  assert.ok(
    profile.includes("setFinancialsPeriod"),
    "toggle switches the displayed periods",
  );
  for (const row of [
    "Revenue",
    "Net profit",
    "Operating margin",
    "Net margin",
    "EPS",
  ]) {
    assert.ok(profile.includes(row), `results table has a ${row} row`);
  }
  // The table reads the toggled periods, never a hard-coded series.
  assert.ok(
    profile.includes("periods={displayPeriods}"),
    "chart draws the toggled periods",
  );
  assert.ok(
    profile.includes("displayPeriods.map((period)"),
    "results table maps the toggled periods",
  );
  // YoY callouts for the latest period, in the Groww shape.
  assert.ok(
    profile.includes("fin-callouts"),
    "latest-period YoY callouts render",
  );
  assert.ok(
    profile.includes("revenueYoY") && profile.includes("profitYoY"),
    "callouts read revenueYoY / profitYoY from the response",
  );
});

test("G2: latest-quarter strip sits under 02 · The numbers", () => {
  const numbersAt = profile.indexOf("<strong>02</strong>");
  const stripAt = profile.indexOf('aria-label="Latest quarter results"');
  const technicalsAt = profile.indexOf("<strong>03</strong>");
  assert.ok(
    numbersAt !== -1 && stripAt > numbersAt && stripAt < technicalsAt,
    "strip renders between sections 02 and 03",
  );
  assert.ok(
    profile.includes("Latest results unavailable"),
    "strip has an honest line when Yahoo reports no quarterly results",
  );
  assert.ok(
    profile.includes("latestQuarter"),
    "strip reads the latest quarterly entry",
  );
});

test("G2: honest empty states — no chart of zeros, statements render only when returned", () => {
  assert.ok(
    profile.includes("Financial results are unavailable for this stock"),
    "empty state when quarterly and annual are both empty",
  );
  assert.ok(
    profile.includes("!hasFinancials"),
    "empty state is gated on the data, not on the fetch succeeding",
  );
  assert.ok(
    profile.includes("Statements unavailable for this stock"),
    "statements-unavailable wording renders when no statement renders",
  );
  // Contract correction (4 Dec): the endpoint returns the balanceSheet /
  // cashFlow series only when coverage is adequate, so the tables render
  // from their presence — not from the statementsAvailable flag.
  assert.ok(
    profile.includes("balanceSheetView") && profile.includes("cashFlowView"),
    "statement tables render from the returned series, per view",
  );
  assert.ok(
    profile.includes("Statements unavailable for this stock") &&
      profile.includes("!balanceSheetView && !cashFlowView"),
    "the unavailable note shows only when neither statement renders",
  );
  assert.ok(
    profile.includes("financialsError"),
    "a failed fetch shows an error with a retry, not stale figures",
  );
});

test("G14: earnings-surprise sub-table with beat/miss chips and the last-4 count", () => {
  assert.ok(
    profile.includes("Earnings surprise"),
    "surprise sub-table heading renders inside Financials",
  );
  for (const header of ["EPS actual", "EPS estimate", "Surprise"]) {
    assert.ok(profile.includes(header), `surprise table has ${header}`);
  }
  assert.ok(
    profile.includes("fin-surprise-chip"),
    "beat/miss chips render next to the surprise %",
  );
  for (const chip of ["Beat", "Miss", "In line"]) {
    assert.ok(profile.includes(chip), `chip label ${chip} exists`);
  }
  assert.ok(
    profile.includes("epsActual") && profile.includes("epsEstimate"),
    "surprise table reads epsActual / epsEstimate from the response",
  );
  assert.ok(
    profile.includes("surprisePct"),
    "surprise % read from the response",
  );
  assert.ok(
    profile.includes("surpriseBeats.beats") &&
      profile.includes("of last") &&
      profile.includes("quarters"),
    "beat/miss count line renders (Beat N of last M quarters)",
  );
  assert.ok(
    profile.includes("No earnings-surprise data from Yahoo for this stock"),
    "honest line when the surprise series is empty",
  );
});

test("G14: countSurpriseBeats counts beats from the fixture shape, skipping quarters without an estimate", () => {
  // The backend contract shape: last 4 quarters, surprisePct in
  // percent points, null when Yahoo has no estimate.
  const surprise = [
    {
      label: "Q1 FY26",
      date: "2025-06-30",
      epsActual: 12.4,
      epsEstimate: 11.8,
      surprisePct: 5.08,
    },
    {
      label: "Q4 FY25",
      date: "2025-03-31",
      epsActual: 11.1,
      epsEstimate: 11.5,
      surprisePct: -3.48,
    },
    {
      label: "Q3 FY25",
      date: "2024-12-31",
      epsActual: 10.9,
      epsEstimate: 10.2,
      surprisePct: 6.86,
    },
    {
      label: "Q2 FY25",
      date: "2024-09-30",
      epsActual: 9.8,
      epsEstimate: 9.1,
      surprisePct: 7.69,
    },
  ];
  assert.deepEqual(countSurpriseBeats(surprise), { beats: 3, defined: 4 });
  assert.deepEqual(countSurpriseBeats([]), { beats: 0, defined: 0 });
  assert.deepEqual(
    countSurpriseBeats([
      { surprisePct: null },
      { surprisePct: 0 },
      { surprisePct: -1.5 },
    ]),
    { beats: 0, defined: 2 },
    "a null surprise is skipped, a 0% surprise is in line, not a beat",
  );
});

test("lib/market.ts: FinancialsResponse declares the backend contract with nullable numerics", () => {
  const nullableNumber = (field) =>
    new RegExp(`${field}: number \\| null`).test(marketLib);
  for (const field of [
    "revenue",
    "netIncome",
    "operatingMargin",
    "netMargin",
    "eps",
    "revenueYoY",
    "profitYoY",
  ]) {
    assert.ok(
      nullableNumber(field),
      `FinancialPeriod.${field} is number | null`,
    );
  }
  for (const field of ["epsActual", "epsEstimate", "surprisePct"]) {
    assert.ok(
      nullableNumber(field),
      `EarningsSurpriseEntry.${field} is number | null`,
    );
  }
  assert.ok(
    /quarterly: FinancialPeriod\[\]/.test(marketLib),
    "quarterly is FinancialPeriod[]",
  );
  assert.ok(
    /annual: FinancialPeriod\[\]/.test(marketLib),
    "annual is FinancialPeriod[]",
  );
  assert.ok(
    /surprise: EarningsSurpriseEntry\[\]/.test(marketLib),
    "surprise is EarningsSurpriseEntry[]",
  );
  assert.ok(
    /statementsAvailable: boolean/.test(marketLib),
    "statementsAvailable is a boolean flag",
  );
});

test("no invented-data paths: no hard-coded revenue/profit figures in the component", () => {
  // The Groww audit's example figures must never appear as literals —
  // every figure on screen comes from the financials response.
  for (const figure of ["1,29,359", "21,537", "129359", "21537"]) {
    assert.ok(
      !profile.includes(figure),
      `hard-coded figure ${figure} must not appear in the component`,
    );
  }
  assert.ok(
    profile.includes("financials?.quarterly"),
    "quarterly series read from the fetched response",
  );
  assert.ok(
    profile.includes("financials?.surprise"),
    "surprise series read from the fetched response",
  );
});

test("market.css: Financials classes exist and use Forest & Volt tokens in both themes", () => {
  for (const cls of [
    ".fin-latest-quarter-stats",
    ".fin-callouts",
    ".fin-chart-legend",
    ".fin-surprise-chip",
  ]) {
    assert.ok(marketCss.includes(cls), `market.css defines ${cls}`);
  }
  assert.ok(
    marketCss.includes("var(--color-dash-green)") &&
      marketCss.includes("var(--color-dash-red)"),
    "beat/miss chips use the theme's green/red tokens, not hard-coded colours",
  );
  assert.ok(
    marketCss.includes("font-size: 0.875rem") &&
      marketCss.includes("font-size: 0.6875rem"),
    "role-based type scale: 14px body, 11px labels/chips",
  );
});

test("render: StockProfile mounts the Financials section and the latest-quarter strip in their loading states", () => {
  const html = render(
    createElement(
      ToastProvider,
      null,
      createElement(StockProfile, { symbol: "RELIANCE", user: stubUser }),
    ),
  );
  // The Financials panel is outside the tab conditionals, so it renders
  // on the default overview tab; News/Filings panels mount only on
  // their tabs, so only their tab buttons are asserted here.
  assert.match(html, /Financials/);
  assert.match(html, /Loading financials…/);
  assert.match(html, /Loading latest results…/);
  assert.match(html, /Filings &amp; events/);
});
