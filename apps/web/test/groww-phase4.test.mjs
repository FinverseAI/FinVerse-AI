// Groww Phase 4 (P2) — source-level agreement checks: the frontend
// renders the Phase 4 contracts, never invents numbers, and keeps
// honest empty states. Sections are delimited per worker so two
// workers can append without rewriting each other's tests.
//
// === MARKET MODULE (G17/G24/G25) — market worker ===
// === STOCK PAGE (G21/G22/G23/G16) — stock-page worker (append below) ===
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const render = (element) => renderToString(element);
const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

// Negative assertions must judge rendered copy, not doc comments: a
// comment explaining why something is absent ("no band wrapper here",
// "a lazy AI summary") is not a rendered claim.
const stripComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

const { sectorSlug } = await import("../lib/market.ts");
const { SectorPage } =
  await import("../app/(module-two)/market/sector/sector-page.tsx");
const { NewsPage } =
  await import("../app/(module-two)/market/news/news-page.tsx");
const { ToastProvider } = await import("../lib/toast.tsx");
const { MarketBoard } =
  await import("../app/(module-two)/market/market-board.tsx");
const { guestMarketOverview, guestScreen } = await import("../lib/guest.ts");

const sectorPage = readSource("app/(module-two)/market/sector/sector-page.tsx");
const newsPage = readSource("app/(module-two)/market/news/news-page.tsx");
const marketBoard = readSource("app/(module-two)/market/market-board.tsx");
const overviewPanels = readSource(
  "app/(module-two)/market/overview-panels.tsx",
);
const marketLib = readSource("lib/market.ts");

// --- G17: sector slugs mirror the backend exactly ------------------------

test("G17: sectorSlug mirrors the backend sectorSlug()", () => {
  assert.equal(sectorSlug("Financial Services"), "financial-services");
  assert.equal(
    sectorSlug("Automobile and Auto Components"),
    "automobile-and-auto-components",
  );
  // The comma + ampersand case: "and" is NOT inserted — the backend
  // slug is oil-gas-consumable-fuels, and a naive slugify would
  // produce oil-gas-and-consumable-fuels and 404.
  assert.equal(
    sectorSlug("Oil, Gas & Consumable Fuels"),
    "oil-gas-consumable-fuels",
  );
  assert.equal(
    sectorSlug("Fast Moving Consumer Goods"),
    "fast-moving-consumer-goods",
  );
  assert.equal(sectorSlug("Information Technology"), "information-technology");
});

// --- G17/G24/G25: forwarder routes hit the contract paths -----------------

test("G17/G24/G25: web forwarders call the contract endpoint paths", () => {
  const sectorRoute = readSource("app/api/market/sector/[slug]/route.ts");
  assert.match(
    sectorRoute,
    /\/api\/market\/sector\/\$\{encodeURIComponent\(slug\)\}/,
    "sector forwarder calls GET /api/market/sector/:slug",
  );
  const newsRoute = readSource("app/api/market/news/route.ts");
  assert.match(
    newsRoute,
    /forwardApiRequest\(request, "\/api\/market\/news"\)/,
    "news forwarder calls GET /api/market/news",
  );
  const moversRoute = readSource("app/api/market/movers/route.ts");
  assert.match(
    moversRoute,
    /forwardApiRequest\(request, "\/api\/market\/movers"\)/,
    "movers forwarder calls GET /api/market/movers",
  );
});

// --- G17: sector detail page ----------------------------------------------

test("G17: sector page is plain dash-panels — no band wrapper (negative)", () => {
  assert.ok(
    !stripComments(sectorPage).includes("fv-band"),
    "no .fv-band on the sector page: banding it would be a new pattern",
  );
  assert.ok(
    sectorPage.includes("dash-panel"),
    "sector sections are plain dash-panels",
  );
  assert.ok(
    sectorPage.includes("StockTable"),
    "constituents reuse the existing StockTable",
  );
  assert.ok(
    sectorPage.includes("trendUnavailable"),
    "trendUnavailable drives the honest trend state",
  );
  assert.match(
    sectorPage,
    /Sector trend unavailable/,
    "an unavailable trend says so instead of rendering a flat line",
  );
  assert.match(
    sectorPage,
    /mean price, not an index level/,
    "the trend is labelled as a mean constituent close, not an index",
  );
});

test("render: SectorPage mounts in its loading state", () => {
  const html = render(
    createElement(
      ToastProvider,
      null,
      createElement(SectorPage, { slug: "financial-services" }),
    ),
  );
  assert.match(html, /Sector/);
  assert.match(html, /Loading sector…/);
  assert.match(html, /Back to market overview/);
});

// --- G24: market news hub ---------------------------------------------------

test("G24: news hub filters match the contract categories", () => {
  for (const category of ["All", "Markets", "Earnings", "Economy"]) {
    assert.ok(
      newsPage.includes(`"${category}"`),
      `news hub offers the ${category} filter`,
    );
  }
  assert.ok(
    !newsPage.includes('"Politics"') && !newsPage.includes('"Sports"'),
    "no filter outside the contract's four categories",
  );
  assert.ok(
    newsPage.includes("finverse:ask-context"),
    "Ask about this news dispatches the finverse:ask-context event",
  );
  assert.ok(
    newsPage.includes("prefill") && newsPage.includes("contextLine"),
    "the dispatch carries the same prefill/contextLine detail as the stock page",
  );
  assert.match(
    newsPage,
    /headline only, no article body/,
    "the ask context never claims an article body exists",
  );
});

test("G24: news hub is plain dash-panels — no band wrapper (negative)", () => {
  assert.ok(
    !stripComments(newsPage).includes("fv-band"),
    "no .fv-band on the news page: banding it would be a new pattern",
  );
  assert.ok(
    newsPage.includes("dash-panel"),
    "news sections are plain dash-panels",
  );
  assert.ok(
    !newsPage.includes("unstable_cache") && !newsPage.includes("revalidate"),
    "no second cache layer — the 6h cache lives backend-side",
  );
});

test("render: NewsPage mounts in its loading state", () => {
  const html = render(
    createElement(ToastProvider, null, createElement(NewsPage, {})),
  );
  assert.match(html, /Market news/);
  assert.match(html, /Loading market news…/);
});

// --- G25: movers expansion --------------------------------------------------

test("G25: Session movers expand to top 10 with Show more, List/Deck kept", () => {
  assert.ok(
    marketBoard.includes("Show more"),
    "movers lists offer a Show more expansion",
  );
  assert.match(
    marketBoard,
    /quotes\.slice\(0, 5\)/,
    "lists still show the top 5 by default",
  );
  assert.match(
    marketBoard,
    /expanded \? quotes : quotes\.slice\(0, 5\)/,
    "expansion reveals the full list (top 10 from the endpoint)",
  );
  assert.ok(
    marketBoard.includes("/api/market/movers"),
    "the panel reads the movers endpoint, not just the universe",
  );
  assert.ok(
    marketBoard.includes("failedOpen"),
    "the panel respects the endpoint's failedOpen flag",
  );
  assert.match(
    marketBoard,
    /Last known movers/,
    "a failedOpen response says the ranks are last known",
  );
  assert.ok(
    marketBoard.includes('"list"') && marketBoard.includes('"deck"'),
    "the List/Deck toggle is kept",
  );
});

test("G25: movers fall back to the universe lists when the endpoint is down", () => {
  assert.match(
    marketBoard,
    /universeGainers|universeLosers|universeMostActive/,
    "universe-derived rankings remain as the fallback",
  );
  const html = render(
    createElement(MarketBoard, {
      snapshot: guestScreen(),
      overview: guestMarketOverview(),
    }),
  );
  // Guest fixtures: no movers fetch runs under renderToString, so the
  // fallback lists render — and the expansion is offered when a list
  // has more than 5 rows.
  assert.match(html, /Session movers/);
  assert.match(html, /Show more/);
});

// --- G17: sector links on the overview --------------------------------------

test("G17: heatmap links to sector pages without rewiring the click", () => {
  assert.ok(
    overviewPanels.includes("View sector →"),
    "the heatmap panel links to the selected sector's page",
  );
  assert.ok(
    overviewPanels.includes("Sector pages:"),
    "the heatmap panel lists every sector page",
  );
  assert.match(
    overviewPanels,
    /onSelect\(selected === sector\.sector \? null : sector\.sector\)/,
    "the heatmap cell click still toggles the table filter",
  );
  assert.ok(
    overviewPanels.includes("/market/news"),
    "the news rail links to the news hub",
  );
});

test("G17: lib/market.ts carries the Phase 4 sector/movers/news shapes", () => {
  for (const name of [
    "SectorDetailResponse",
    "MoversResponse",
    "NewsHubResponse",
    "NewsHubCategory",
  ]) {
    assert.ok(marketLib.includes(name), `lib/market.ts exports ${name}`);
  }
  assert.match(
    marketLib,
    /trendUnavailable: boolean/,
    "the sector shape carries trendUnavailable",
  );
  assert.match(
    marketLib,
    /failedOpen: boolean/,
    "the movers shape carries failedOpen",
  );
});

// === STOCK PAGE (G21/G22/G23/G16) — stock-page worker: append below ===

// --- G21/G22/G23/G16: stock page -------------------------------------------

const { StochasticChart } =
  await import("../app/(module-two)/market/price-chart.tsx");

const profile = readSource(
  "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
);
const priceChart = readSource("app/(module-two)/market/price-chart.tsx");
const valuationRoute = readSource("app/api/market/valuation/[symbol]/route.ts");

test("G21: Bollinger Bands (20, 2) overlay on the price chart with a toggle and a %B reading", () => {
  assert.ok(
    marketLib.includes("bollinger20"),
    "HistoryIndicators carries bollinger20 (upper/middle/lower/percentB)",
  );
  assert.ok(marketLib.includes("percentB"), "Bollinger type carries percentB");
  assert.ok(
    profile.includes("Bollinger (20, 2)"),
    "price chart has a Bollinger (20, 2) toggle",
  );
  assert.ok(
    profile.includes("bollingerOverlays"),
    "Bollinger upper/middle/lower ride the PriceChart overlay path",
  );
  assert.ok(
    profile.includes('"Bollinger upper"') &&
      profile.includes('"Bollinger middle"') &&
      profile.includes('"Bollinger lower"'),
    "all three Bollinger lines are drawn",
  );
  assert.ok(
    profile.includes("%B (Bollinger)"),
    "%B reading is shown under the chart",
  );
  assert.ok(
    profile.includes("bollingerReading(latestPercentB)"),
    "%B reading labels where the close sits inside the bands",
  );
  // Off by default so the chart stays readable.
  assert.ok(
    profile.includes("bollinger: false"),
    "Bollinger overlay starts off",
  );
});

test("G21: Stochastic (14, 3, 3) chart styled like the RSI chart", () => {
  assert.ok(
    marketLib.includes("stochastic1433"),
    "HistoryIndicators carries stochastic1433 (k/d)",
  );
  assert.ok(
    priceChart.includes("export function StochasticChart"),
    "price-chart exports a StochasticChart",
  );
  assert.ok(
    priceChart.includes("Stochastic (14, 3, 3)"),
    "Stochastic chart names its parameters",
  );
  assert.ok(
    priceChart.match(/StochasticChart[\s\S]{0,4000}\[20, 80\]/),
    "Stochastic chart draws the 20/80 bands",
  );
  assert.ok(
    profile.includes("StochasticChart"),
    "Technicals section renders the Stochastic chart",
  );
  assert.ok(
    profile.includes("Stochastic (14, 3, 3)"),
    "Technicals panel is titled Stochastic (14, 3, 3)",
  );
  assert.ok(
    profile.includes("stochasticReading(latestStochK)"),
    "Stochastic reading uses the 20/80 bands",
  );
});

test("negative: no VWAP anywhere on the stock page", () => {
  for (const [name, source] of [
    ["stock-profile", profile],
    ["price-chart", priceChart],
    ["market lib", marketLib],
  ]) {
    assert.ok(
      !stripComments(source).match(/vwap/i),
      `${name} never mentions VWAP — no daily approximation is built`,
    );
  }
});

test("G22: valuation history via a new web forwarder route, derived label, median + current P/E", () => {
  assert.ok(
    valuationRoute.includes("/api/market/valuation/"),
    "forwarder route calls the backend valuation endpoint",
  );
  assert.ok(
    valuationRoute.includes("encodeURIComponent(symbol)"),
    "forwarder route encodes the symbol",
  );
  assert.ok(
    marketLib.includes("ValuationResponse"),
    "lib/market.ts carries the ValuationResponse type",
  );
  assert.ok(
    marketLib.includes("medianPe"),
    "valuation type carries the 5-year median P/E",
  );
  assert.ok(
    profile.includes("Valuation history"),
    "Financials section has a Valuation history subsection",
  );
  assert.ok(
    profile.includes("ValuationChart"),
    "P/E line chart renders the quarterly points",
  );
  assert.ok(
    profile.includes("5-year median P/E"),
    "median P/E is shown as a stat and a dashed line",
  );
  assert.ok(profile.includes("Current P/E"), "current P/E is shown as a stat");
  // The derived label is a contract requirement: Yahoo reports no
  // trailing-P/E history, so the points must never be presented as
  // a reported series.
  assert.ok(
    profile.includes("Derived from price ÷ TTM EPS"),
    "valuation chart is labelled as derived from price ÷ TTM EPS",
  );
  assert.ok(
    profile.match(/Yahoo\s+reports no trailing-P\/E history/),
    "chart explains why the points are derived, not reported",
  );
  assert.ok(
    profile.includes("/api/market/valuation/"),
    "stock page fetches valuation history from the forwarder",
  );
});

test("G22: honest empty state when the backend reports unavailable", () => {
  assert.ok(
    profile.includes("P/E history is unavailable for this stock."),
    "empty state names the missing P/E history",
  );
  assert.ok(
    profile.includes("valuation.unavailable"),
    "empty state is keyed on the backend's unavailable flag",
  );
  assert.ok(
    profile.includes("no valuation history is shown here — none is invented"),
    "empty state says nothing is invented",
  );
});

test("G23: insider feed under peers with buy/sell chips and a net sentiment gauge", () => {
  assert.ok(
    marketLib.includes("InsiderTransaction"),
    "lib/market.ts carries the InsiderTransaction type",
  );
  assert.ok(
    marketLib.includes("insiderFeed"),
    "profile fundamentals carry insiderFeed",
  );
  assert.ok(
    marketLib.includes("insiderSentiment"),
    "profile fundamentals carry insiderSentiment",
  );
  assert.ok(
    profile.includes("Insider transactions"),
    "Research Overview tab has an Insider transactions section",
  );
  assert.ok(
    profile.includes("Net insider sentiment"),
    "sentiment gauge shows net buying/selling with buy/sell counts",
  );
  assert.ok(
    profile.includes("fundamentals.insiderFeed"),
    "feed renders from the profile's insiderFeed",
  );
  for (const column of ["Date", "Insider", "Relation", "Shares", "Value"]) {
    assert.ok(
      profile.includes(`<th scope="col">${column}</th>`),
      `insider table has a ${column} column`,
    );
  }
  assert.ok(
    profile.includes('"Buy"') && profile.includes('"Sell"'),
    "feed rows carry Buy/Sell chips",
  );
  assert.ok(
    profile.includes("transactionType"),
    "chip is keyed on the backend's buy/sell transactionType",
  );
});

test("G23: honest empty state for .NS — Yahoo insider data is US SEC-based", () => {
  assert.ok(
    profile.includes("No insider transactions reported."),
    "empty feed states that nothing is reported",
  );
  assert.ok(
    profile.includes("US SEC filings"),
    "empty state explains the data is US SEC-based",
  );
  assert.ok(
    profile.includes("Indian-listed stocks have none here"),
    "empty state names the .NS case honestly",
  );
});

test("G16: shareholding donut from Yahoo aggregates, never promoter/FII/DII", () => {
  assert.ok(
    marketLib.includes("Shareholding"),
    "lib/market.ts carries the Shareholding type",
  );
  assert.ok(
    marketLib.includes("insidersPct") &&
      marketLib.includes("institutionsPct") &&
      marketLib.includes("publicPct"),
    "shareholding type is insiders/institutions/public fractions",
  );
  assert.ok(
    profile.includes("ShareholdingDonut"),
    "stock page renders a shareholding donut",
  );
  assert.ok(
    profile.includes("Yahoo aggregates"),
    "donut is labelled as Yahoo aggregates",
  );
  assert.ok(
    profile.includes("These are not promoter / FII / DII holdings."),
    "donut caption says plainly these are not promoter/FII/DII",
  );
  // The donut legend labels are Insiders / Institutions / Public —
  // never Promoter / FII / DII as slices.
  const donutAt = profile.indexOf("function ShareholdingDonut");
  assert.ok(donutAt !== -1, "ShareholdingDonut component found");
  const donut = profile.slice(donutAt, donutAt + 6000);
  assert.ok(donut.includes('"Insiders"'), "donut legend has Insiders");
  assert.ok(donut.includes('"Institutions"'), "donut legend has Institutions");
  assert.ok(donut.includes('"Public"'), "donut legend has Public");
  assert.ok(
    !stripComments(donut).match(/promoter|FII|DII/i),
    "donut itself never labels a slice promoter/FII/DII",
  );
});

test("G16: .NS honest state — Indian detail not available, exchanges block automated access", () => {
  assert.ok(
    profile.match(
      /Indian shareholding detail \(promoter\/FII\/DII\) not\s+available — exchanges block automated access\./,
    ),
    ".NS note states Indian detail is unavailable and why",
  );
  assert.ok(
    profile.includes("isIndianListed"),
    ".NS note is keyed on the Indian-listed symbol",
  );
  assert.ok(
    profile.includes("Shareholding aggregates unavailable."),
    "empty state when Yahoo reports no aggregates at all",
  );
});

test("render: StochasticChart draws %K and %D on a 0–100 scale", () => {
  const k = [null, null, 55, 62, 48, 71, 66];
  const d = [null, null, null, 58, 56, 60, 64];
  const dates = [
    "2026-11-24",
    "2026-11-25",
    "2026-11-26",
    "2026-11-27",
    "2026-11-28",
    "2026-12-01",
    "2026-12-02",
  ];
  const html = render(createElement(StochasticChart, { k, d, dates }));
  assert.match(html, /Stochastic \(14, 3, 3\) chart/);
  assert.match(html, /latest %K 66\.0/);
  assert.match(html, /%K/);
  assert.match(html, /%D/);
});

test("render: StochasticChart shows its honest empty state with too little history", () => {
  const html = render(
    createElement(StochasticChart, {
      k: [null, 42],
      d: [null, null],
      dates: ["2026-12-01", "2026-12-02"],
    }),
  );
  assert.match(html, /Stochastic needs at least 17 trading days/);
});
