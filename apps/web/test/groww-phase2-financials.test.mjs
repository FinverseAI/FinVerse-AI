// Groww Phase 2 — stock page: G2 financials + G14 earnings surprise.
// Complements groww-phase2-stock.test.mjs (which covers the same
// feature from the implementation angle): this file pins the contract
// the page was built against — section order, toggle, surprise table +
// beat/miss count, empty states — and guards the reconciliation that
// merged two parallel workers' implementations of this section (single
// FinancialPeriod / FinancialsResponse declarations, no dangling
// references to the superseded contract shape).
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

const occurrences = (source, needle) => source.split(needle).length - 1;

test("G2: 05 · Financials sits between 04 · Analyst view and 06 · News (07 · Filings last)", () => {
  // NOTE: the parallel worker renumbered News 05 → 06 and Filings
  // 06 → 07 when Financials took 05 — the audit's "05 is free"
  // premise was wrong (News already carried 05), and two sections
  // cannot share a number. The order below is the reconciled one.
  const at = (num) =>
    profile.indexOf(`<strong>${String(num).padStart(2, "0")}</strong>`);
  const analystAt = at(4);
  const financialsAt = profile.indexOf(
    "<strong>05</strong>\n            <span>Financials</span>",
  );
  const newsAt = profile.indexOf("<strong>06</strong>");
  const filingsAt = profile.indexOf("<strong>07</strong>");
  assert.ok(analystAt !== -1, "04 · Analyst view exists");
  assert.ok(financialsAt !== -1, "05 · Financials exists");
  assert.ok(newsAt !== -1, "06 · News exists");
  assert.ok(filingsAt !== -1, "07 · Filings & events exists");
  assert.ok(
    analystAt < financialsAt &&
      financialsAt < newsAt &&
      financialsAt < filingsAt,
    "Financials (05) follows Analyst view (04) and precedes both News (06) and Filings (07)",
  );
  assert.ok(
    profile.includes("<span>Financials</span>"),
    "Financials section heading renders",
  );
  // Financials is a dash-panel inside .stock-research-grid, before the
  // tab-conditional overview content — visible on every tab like 01–04.
  const gridAt = profile.indexOf('className="stock-research-grid');
  const sectionAt = profile.indexOf('aria-label="Financials"');
  const overviewAt = profile.indexOf('{tab === "overview"');
  assert.ok(
    gridAt !== -1 && sectionAt > gridAt && sectionAt < overviewAt,
    "Financials panel is the first child of .stock-research-grid",
  );
});

test("G2: Quarterly / Annual toggle exists and switches the displayed periods", () => {
  assert.ok(
    profile.includes('aria-label="Results period"'),
    "toggle group is labelled",
  );
  assert.ok(
    profile.includes("aria-pressed={financialsPeriod === option}"),
    "toggle buttons carry aria-pressed",
  );
  for (const label of ["Quarterly", "Annual"]) {
    assert.ok(profile.includes(label), `toggle offers ${label}`);
  }
  assert.ok(
    profile.includes("setFinancialsPeriod"),
    "toggle switches the displayed periods",
  );
  assert.ok(
    profile.includes("displayPeriods"),
    "chart and table read the toggled periods",
  );
});

test("G2: revenue bars + net-profit line chart and results table render from the response", () => {
  assert.ok(
    profile.includes("FinancialsChart"),
    "hand-rolled SVG chart renders the results",
  );
  assert.ok(
    profile.includes("Revenue bars and net profit line"),
    "chart carries an accessible description",
  );
  assert.ok(
    profile.includes("periods={displayPeriods}"),
    "chart draws the toggled periods",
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
  assert.ok(
    profile.includes("fin-callouts"),
    "latest-period YoY callouts render",
  );
  assert.ok(
    profile.includes("revenueYoY") && profile.includes("profitYoY"),
    "callouts read revenueYoY / profitYoY from the response",
  );
});

test("G2: latest-quarter strip sits under 02 · The numbers with an honest unavailable line", () => {
  const numbersAt = profile.indexOf("<strong>02</strong>");
  const stripAt = profile.indexOf('aria-label="Latest quarter results"');
  const technicalsAt = profile.indexOf("<strong>03</strong>");
  assert.ok(
    numbersAt !== -1 && stripAt > numbersAt && stripAt < technicalsAt,
    "strip renders between sections 02 and 03",
  );
  assert.ok(
    profile.includes("fin-latest-quarter"),
    "strip is a dash-panel with its own layout class",
  );
  assert.ok(
    profile.includes("Latest results unavailable"),
    "strip has an honest line when Yahoo reports no quarterly results",
  );
});

test("G2/G14: honest empty states — no chart of zeros, no invented figures", () => {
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
    "statements-unavailable note renders when the flag is false",
  );
  assert.ok(
    profile.includes("financialsError"),
    "a failed fetch shows an error with a retry, not stale figures",
  );
  // The Financials section itself contains no hard-coded money figure
  // or ₹ literal — every number comes from the fetched response.
  const section = profile.slice(
    profile.indexOf('aria-label="Financials"'),
    profile.indexOf('{tab === "overview"'),
  );
  assert.ok(section.length > 0, "Financials section slice is non-empty");
  assert.ok(!section.includes("₹"), "no ₹ literal inside the section");
  for (const figure of ["1,29,359", "21,537", "129359", "21537"]) {
    assert.ok(
      !section.includes(figure),
      `hard-coded figure ${figure} must not appear in the section`,
    );
  }
});

test("G14: earnings-surprise sub-table with beat/miss chips and the beat count", () => {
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
    profile.includes("countSurpriseBeats(financials?.surprise ?? [])"),
    "beat/miss count is computed from the surprise series",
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

test("G2: mobile card view — density row height is overridden and tables carry data-labels", () => {
  // Root cause (found by live 390px verification): the density system
  // sets a fixed height on every `table tr` (2rem compact / 4rem
  // comfortable). In normal table layout that height is a minimum and
  // rows grow; in the ≤640px card view the row is a block box, so the
  // height is fixed and the stacked cells overflow it — values pile
  // onto each other. The card-view block must override it.
  const marketCss = readSource("app/(module-two)/market/market.css");
  assert.ok(
    marketCss.includes('[data-density="comfortable"] .stock-table tr'),
    "card view overrides the comfortable density row height",
  );
  assert.ok(
    marketCss.includes('[data-density="compact"] .stock-table tr'),
    "card view overrides the compact density row height",
  );
  // In card view the header is hidden, so each value needs its column
  // label from data-label — otherwise the cards show bare numbers.
  const section = profile.slice(
    profile.indexOf('aria-label="Financials"'),
    profile.indexOf('{tab === "overview"'),
  );
  assert.ok(
    section.includes("data-label={period.label}"),
    "results-table value cells carry their period as data-label",
  );
  for (const label of ["EPS actual", "EPS estimate", "Surprise"]) {
    assert.ok(
      section.includes(`data-label="${label}"`),
      `surprise-table cells carry data-label="${label}"`,
    );
  }
});

test("contract correction (4 Dec): last 4 quarters / last 4 fiscal years — never 8 / 5", () => {
  // Yahoo caps the quarterly series at 4 and the annual series at 4.
  // The first draft's "Last 8 quarters" / "Last 5 fiscal years" copy
  // overstated the coverage.
  assert.ok(
    profile.includes("Last 4 quarters"),
    "toggle copy says last 4 quarters",
  );
  assert.ok(
    profile.includes("Last 4 fiscal years"),
    "toggle copy says last 4 fiscal years",
  );
  assert.ok(
    !profile.includes("Last 8 quarters") &&
      !profile.includes("Last 5 fiscal years"),
    "no copy claims 8 quarters or 5 fiscal years",
  );
  assert.ok(
    /last 4 quarters/.test(marketLib),
    "lib/market.ts documents the 4-quarter cap",
  );
});

test("contract correction (4 Dec): latestQuarter + beatMiss read from the endpoint; statement tables render when returned", () => {
  assert.ok(
    profile.includes("financials?.latestQuarter"),
    "latest-quarter strip reads the endpoint's latestQuarter",
  );
  assert.ok(
    profile.includes("financials?.beatMiss"),
    "beat/miss count reads the endpoint's beatMiss",
  );
  // Statement tables render only when the endpoint returns the series;
  // a series empty for the active view falls back to the other view.
  assert.ok(
    profile.includes("StatementTable"),
    "balance-sheet / cash-flow tables render from the returned series",
  );
  for (const heading of ["Balance sheet", "Cash flow"]) {
    assert.ok(profile.includes(heading), `${heading} table renders`);
  }
  for (const row of [
    "Total assets",
    "Total liabilities",
    "Total debt",
    "Cash & equivalents",
    "Stockholders' equity",
    "Operating cash flow",
    "Free cash flow",
    "Capital expenditure",
  ]) {
    assert.ok(profile.includes(row), `statement table has a ${row} row`);
  }
  assert.ok(
    profile.includes("balanceSheetView") && profile.includes("cashFlowView"),
    "each statement follows the toggle with a fallback to the other view",
  );
  assert.ok(
    profile.includes("Showing cached results"),
    "stale cached results are labelled, not passed off as fresh",
  );
  // lib/market.ts declares the corrected response shape.
  assert.ok(
    /latestQuarter: FinancialPeriod \| null/.test(marketLib),
    "latestQuarter is declared FinancialPeriod | null",
  );
  assert.ok(
    /beatMiss: FinancialBeatMiss/.test(marketLib),
    "beatMiss is declared FinancialBeatMiss",
  );
  assert.ok(
    /balanceSheet\?: \{/.test(marketLib) && /cashFlow\?: \{/.test(marketLib),
    "balanceSheet / cashFlow are optional series on the response",
  );
  assert.ok(
    /unavailable: boolean/.test(marketLib) && /stale: boolean/.test(marketLib),
    "unavailable and stale are declared booleans",
  );
  assert.ok(
    /totalAssets: number \| null/.test(marketLib),
    "balance-sheet figures are nullable",
  );
  assert.ok(
    /operatingCashFlow: number \| null/.test(marketLib),
    "cash-flow figures are nullable",
  );
});

test("reconciliation: one Financials contract — no duplicate types, no superseded shape", () => {
  assert.equal(
    occurrences(marketLib, "export type FinancialPeriod ="),
    1,
    "FinancialPeriod is declared exactly once in lib/market.ts",
  );
  assert.equal(
    occurrences(marketLib, "export type FinancialsResponse ="),
    1,
    "FinancialsResponse is declared exactly once in lib/market.ts",
  );
  assert.ok(
    /quarterly: FinancialPeriod\[\]/.test(marketLib),
    "quarterly is FinancialPeriod[]",
  );
  assert.ok(
    /surprise: EarningsSurpriseEntry\[\]/.test(marketLib),
    "surprise is EarningsSurpriseEntry[]",
  );
  assert.ok(
    /statementsAvailable: boolean/.test(marketLib),
    "statementsAvailable is a boolean flag",
  );
  // The superseded contract shape (a parallel worker's draft) must
  // not survive anywhere: its field names and the standalone component
  // file it lived in. (beatMiss / balanceSheet / cashFlow were
  // superseded-shape names in the first draft but are real endpoint
  // fields in the corrected contract — they are asserted as present
  // in the test below, not as leftovers.)
  for (const leftover of [
    "period.netProfit",
    "yoyRevenuePct",
    "yoyProfitPct",
    "stock-financials",
    "FinancialsSection",
    "LatestQuarterStrip",
    "formatFinancialAmount",
    "formatMargin",
  ]) {
    assert.ok(
      !profile.includes(leftover) && !marketLib.includes(leftover),
      `no leftover reference to ${leftover}`,
    );
  }
  assert.ok(
    profile.includes(`/api/market/financials/${"${encodedSymbol}"}`),
    "page fetches /api/market/financials/:symbol",
  );
});
