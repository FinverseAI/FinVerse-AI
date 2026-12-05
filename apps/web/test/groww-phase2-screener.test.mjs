// Groww Phase 2 (G3) — screener universe UI: universe chips, index
// filter, new quality filters (ROE, debt/equity, volume, 52-week
// position, PEG), universe size + failed-open notice, StockTable reuse.
// Render tests mount the real component; lib tests exercise the real
// filter builders against fixture stocks (no demo numbers in prod code).
//
// Wire names are the backend-validated contract (apps/web/lib/rag.ts):
// roeMin, debtEquityMax, volumeMin, week52PositionMin, week52PositionMax,
// pegMax; index codes NIFTY50 / NIFTY100 / SENSEX / NIFTYBANK.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");
const render = (element) => renderToString(element).replaceAll("<!-- -->", "");
const noop = () => {};

const screenerSource = readSource("app/(module-two)/market/screener.tsx");
const { ScreenerSection, isServerModeForm } =
  await import("../app/(module-two)/market/screener.tsx");
const { StockTable } =
  await import("../app/(module-two)/market/market-board.tsx");
const {
  buildScreenFilters,
  EMPTY_SCREENER_FORM,
  explainMatch,
  fiftyTwoWeekPosition,
  filterSnapshot,
  isScreenResponse,
  screenerFormFromParams,
  screenerFormToParams,
} = await import("../lib/rag.ts");
const { guestScreen } = await import("../lib/guest.ts");

const screen = guestScreen();
const renderScreener = (snapshot, snapshotError = "") =>
  render(
    createElement(ScreenerSection, {
      snapshot,
      snapshotError,
      onRetry: noop,
    }),
  );

// --- Universe chips ------------------------------------------------------

test("G3: universe selector chips exist — all four, NIFTY 50 default", () => {
  const html = renderScreener(screen);
  assert.match(html, /aria-label="Universe"/);
  for (const label of [
    "NIFTY 50",
    "NIFTY 100",
    "All listed",
    "My holdings+watchlist",
  ]) {
    assert.ok(html.includes(label), `universe chip shows ${label}`);
  }
  assert.equal(
    EMPTY_SCREENER_FORM.universe,
    "nifty50",
    "default universe is NIFTY 50",
  );
  assert.ok(
    screenerSource.includes('"/api/market/screen"'),
    "non-default universes screen through POST /api/market/screen",
  );
});

test("G3: 'All listed' shows its cap honestly", () => {
  assert.ok(
    screenerSource.includes("capped at the top 500 by market cap"),
    "cap note states the top-500 cap",
  );
  assert.ok(
    /form\.universe === "all"/.test(screenerSource),
    "cap note is shown for the All listed universe",
  );
  const html = renderScreener(screen);
  assert.ok(
    html.includes("The NIFTY 50 constituents."),
    "the universe note area renders for the default universe",
  );
});

test("G3: index filter offers only the backend-supported indexes", () => {
  const html = renderScreener(screen);
  assert.match(html, /<option value=""[^>]*>Any index<\/option>/);
  for (const [code, label] of [
    ["NIFTY50", "NIFTY 50"],
    ["NIFTY100", "NIFTY 100"],
    ["SENSEX", "SENSEX"],
    ["NIFTYBANK", "NIFTY Bank"],
  ]) {
    assert.ok(
      html.includes(`value="${code}">${label}</option>`),
      `index option ${label} (code ${code}) present`,
    );
  }
  assert.equal(EMPTY_SCREENER_FORM.index, "", "no index selected by default");
});

// --- New filter rows -------------------------------------------------------

test("G3: new filter rows exist in the Filters panel", () => {
  const html = renderScreener(screen);
  for (const label of [
    "Min ROE (%)",
    "Max debt / equity",
    "Min volume (shares)",
    "Min 52-week position (%)",
    "Max 52-week position (%)",
    "Max PEG",
  ]) {
    assert.ok(html.includes(label), `filter row ${label} renders`);
  }
});

test("G3: buildScreenFilters carries universe, index and the new bounds", () => {
  const filters = buildScreenFilters({
    ...EMPTY_SCREENER_FORM,
    universe: "nifty100",
    index: "SENSEX",
    roeMin: "15",
    debtEquityMax: "1.5",
    volumeMin: "100000",
    week52PositionMin: "80",
    week52PositionMax: "100",
    pegMax: "2",
  });
  assert.equal(filters.universe, "nifty100");
  assert.equal(filters.index, "SENSEX");
  assert.equal(filters.roeMin, 15);
  assert.equal(filters.debtEquityMax, 1.5);
  assert.equal(filters.volumeMin, 100000);
  assert.equal(filters.week52PositionMin, 80);
  assert.equal(filters.week52PositionMax, 100);
  assert.equal(filters.pegMax, 2);
  const defaults = buildScreenFilters(EMPTY_SCREENER_FORM);
  assert.equal(defaults.universe, "nifty50");
  assert.equal(defaults.index, undefined);
  assert.equal(defaults.roeMin, undefined);
  assert.equal(defaults.pegMax, undefined);
});

test("G3: the screen request payload uses the exact backend contract names", () => {
  const payload = buildScreenFilters({
    ...EMPTY_SCREENER_FORM,
    universe: "all",
    index: "NIFTY100",
    roeMin: "15",
    debtEquityMax: "1.5",
    volumeMin: "100000",
    week52PositionMin: "20",
    week52PositionMax: "80",
    pegMax: "2",
  });
  assert.deepEqual(Object.keys(payload).sort(), [
    "debtEquityMax",
    "index",
    "pegMax",
    "roeMin",
    "universe",
    "volumeMin",
    "week52PositionMax",
    "week52PositionMin",
  ]);
  // No legacy names leak into the payload the backend validates.
  for (const legacy of [
    "minRoe",
    "maxDebtEquity",
    "minVolume",
    "min52wPosition",
    "max52wPosition",
    "maxPeg",
  ]) {
    assert.ok(!(legacy in payload), `${legacy} must not be sent`);
  }
  assert.equal(
    payload.index,
    "NIFTY100",
    "index is sent as the wire code, not the display label",
  );
  assert.ok(
    screenerSource.includes('fetch("/api/market/screen"'),
    "the server screen POSTs to /api/market/screen",
  );
  assert.ok(
    screenerSource.includes("body: filtersKey"),
    "the POST body is the built filter payload",
  );
});

test("G3: URL round-trip carries universe, index and the new bounds", () => {
  const form = screenerFormFromParams(
    new URLSearchParams("universe=mine&index=NIFTYBANK&roeMin=15&pegMax=2"),
  );
  assert.equal(form.universe, "mine");
  assert.equal(form.index, "NIFTYBANK");
  assert.equal(form.roeMin, "15");
  assert.equal(form.pegMax, "2");
  const junk = screenerFormFromParams(
    new URLSearchParams("universe=nope&index=NOPE"),
  );
  assert.equal(junk.universe, "nifty50", "junk universe falls back");
  assert.equal(junk.index, "", "junk index falls back");
  const params = screenerFormToParams(form, []);
  assert.equal(params.get("universe"), "mine");
  assert.equal(params.get("index"), "NIFTYBANK");
  assert.equal(params.get("roeMin"), "15");
});

// --- New filters actually filter -------------------------------------------

const stockWith = (overrides) => ({
  symbol: "TEST.NS",
  name: "Test",
  price: 100,
  changePercent: 1,
  marketCap: 1e11,
  trailingPE: 20,
  sector: "Energy",
  rsi14: 50,
  sma20: 90,
  sma50: 80,
  change1moPercent: 5,
  stale: false,
  fiftyTwoWeekHigh: 200,
  fiftyTwoWeekLow: 50,
  volume: 500000,
  returnOnEquity: 18,
  debtEquity: 0.4,
  pegRatio: 1.2,
  ...overrides,
});

test("G3: dividend-yield bounds switch the screen to server mode", () => {
  // The standard snapshot carries no dividendYield on any stock, so a
  // dividend-yield bound filtered client-side matches nothing — the
  // "Dividend" and "Value" presets returned zero results in Filters
  // mode. The backend screen enriches dividend yield from profiles,
  // so these bounds must route to POST /api/market/screen.
  assert.equal(
    isServerModeForm({ ...EMPTY_SCREENER_FORM, minDividendYield: "2" }),
    true,
    "min dividend yield needs the server screen",
  );
  assert.equal(
    isServerModeForm({ ...EMPTY_SCREENER_FORM, maxDividendYield: "5" }),
    true,
    "max dividend yield needs the server screen",
  );
  assert.equal(
    isServerModeForm({ ...EMPTY_SCREENER_FORM, minPe: "10" }),
    false,
    "a P/E-only form still screens client-side",
  );
  assert.equal(
    isServerModeForm(EMPTY_SCREENER_FORM),
    false,
    "an empty form still screens client-side",
  );
});

test("StockTable compact density hides the Volume and RSI columns in the body too", () => {
  // The header filtered Volume/RSI out in compact mode but the body
  // still rendered those cells, so header and rows misaligned.
  const stocks = screen.matches.slice(0, 3);
  const table = render(createElement(StockTable, { stocks }));
  assert.match(table, /data-label="Volume"/);
  assert.match(table, /data-label="RSI 14"/);
  assert.equal(
    [...table.matchAll(/<th /g)].length,
    10,
    "full table: 9 columns + Actions",
  );
  const compact = render(
    createElement(StockTable, { stocks, initialDensity: "compact" }),
  );
  assert.doesNotMatch(compact, /data-label="Volume"/);
  assert.doesNotMatch(compact, /data-label="RSI 14"/);
  assert.equal(
    [...compact.matchAll(/<th /g)].length,
    8,
    "compact: 7 columns + Actions, matching the body cells",
  );
  assert.equal(
    [...compact.matchAll(/<td /g)].length +
      [...compact.matchAll(/<td>/g)].length,
    stocks.length * 8,
    "compact rows carry exactly the header's columns",
  );
});

test("G3: 52-week position is the price inside its 52-week range", () => {
  // Price 100 in [50, 200] sits one third up the range.
  assert.equal(
    fiftyTwoWeekPosition(stockWith({})),
    ((100 - 50) / (200 - 50)) * 100,
  );
  assert.equal(
    fiftyTwoWeekPosition(stockWith({ price: null })),
    null,
    "no price means no position",
  );
  assert.equal(
    fiftyTwoWeekPosition(
      stockWith({ fiftyTwoWeekHigh: 100, fiftyTwoWeekLow: 100 }),
    ),
    null,
    "a flat range means no position",
  );
});

test("G3: filterSnapshot applies the new bounds; missing values cannot pass", () => {
  const snapshot = {
    filters: {},
    universe: ["A.NS", "B.NS"],
    matches: [
      stockWith({ symbol: "A.NS" }),
      stockWith({
        symbol: "B.NS",
        returnOnEquity: null,
        debtEquity: null,
        pegRatio: null,
        volume: null,
        fiftyTwoWeekHigh: null,
        fiftyTwoWeekLow: null,
      }),
    ],
    unavailable: [],
    evaluatedAt: new Date().toISOString(),
  };
  const passing = filterSnapshot(snapshot, {
    roeMin: 15,
    debtEquityMax: 1,
    volumeMin: 1000,
    week52PositionMin: 30,
    week52PositionMax: 40,
    pegMax: 2,
  });
  assert.deepEqual(
    passing.matches.map((s) => s.symbol),
    ["A.NS"],
    "only the stock with values in range passes",
  );
  const unfiltered = filterSnapshot(snapshot, {});
  assert.equal(unfiltered.matches.length, 2, "no bounds, no exclusions");
  assert.ok(
    explainMatch(stockWith({}), { roeMin: 15, pegMax: 2 }).some((r) =>
      r.includes("ROE"),
    ),
    "match reasons cover the new filters",
  );
});

// --- Results area: universe size/label + failed-open notice ----------------

test("G3: results show the universe size and label", () => {
  const html = renderScreener({
    ...screen,
    universeLabel: "NIFTY 100",
    universeSize: 100,
  });
  assert.match(html, /NIFTY 100 · 100 stocks/);
});

test("G3: fallback universe label comes from the response, not the chips", () => {
  const html = renderScreener({
    ...screen,
    universeLabel: "NIFTY 50 (fallback)",
    universeSize: 50,
  });
  assert.match(html, /NIFTY 50 \(fallback\) · 50 stocks/);
  assert.ok(
    screenerSource.includes("screen.universeLabel"),
    "results header reads universeLabel off the response",
  );
  assert.ok(
    !/All listed · \d+ stocks/.test(html),
    "the header never claims All listed when the response says otherwise",
  );
});

test("G3: failed-open shows the honest NIFTY 50 fallback notice", () => {
  const html = renderScreener({
    ...screen,
    universeLabel: "NIFTY 50",
    universeSize: 50,
    failedOpen: true,
  });
  assert.match(html, /Live screener unavailable — showing NIFTY 50 results/);
  const withoutFallback = renderScreener(screen);
  assert.doesNotMatch(
    withoutFallback,
    /Live screener unavailable — showing NIFTY 50 results/,
    "no fallback notice when the live screen worked",
  );
});

test("G3: isScreenResponse accepts the new response fields", () => {
  assert.equal(
    isScreenResponse({
      ...screen,
      universeLabel: "NIFTY 100",
      universeSize: 100,
      failedOpen: false,
    }),
    true,
  );
  assert.equal(
    isScreenResponse({ ...screen, universeSize: "100" }),
    false,
    "a non-numeric universeSize is rejected",
  );
  assert.equal(
    isScreenResponse({ ...screen, failedOpen: "yes" }),
    false,
    "a non-boolean failedOpen is rejected",
  );
});

// --- Results table unchanged -------------------------------------------------

test("G3: results table is still StockTable", () => {
  assert.ok(
    screenerSource.includes("import { Change, StockTable }"),
    "StockTable is still imported from market-board",
  );
  assert.match(
    screenerSource,
    /<StockTable\s+stocks=\{screen\.matches\}\s+screening/,
    "ScreenTable renders StockTable with the matches",
  );
  const html = renderScreener(screen);
  assert.match(html, /Cards/);
  assert.match(html, /Table/);
  assert.match(html, /stocks matched/, "the match count line still renders");
});
