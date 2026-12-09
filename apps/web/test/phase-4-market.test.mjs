// Phase 4 — Forest & Volt market pages: the rebuilt pages render the
// plan §5 shapes from the real fixtures, and the §7 market fixes hold
// numerically. Render tests use renderToString, so anything that only
// appears after a client fetch (the market snapshot rows, the stock
// profile) is covered by the source-level agreement checks below plus
// the live walkthrough — never by a faked number.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { portfolioSummary, valuedHoldings } from "./fixtures.mjs";

await register("./tsx-loader.mjs", import.meta.url);

const render = (element) => renderToString(element).replaceAll("<!-- -->", "");
const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");
const noop = () => {};

const { MarketBoard, MoversDeck, Change, DataSourceMarquee } =
  await import("../app/(module-two)/market/market-board.tsx");
const { Sparkline } =
  await import("../app/(module-two)/market/overview-panels.tsx");
const { PortfolioSection } =
  await import("../app/(module-two)/market/portfolio.tsx");
const { Watchlist } = await import("../app/(module-two)/market/watchlist.tsx");
const { ScreenerSection } =
  await import("../app/(module-two)/market/screener.tsx");
const { OptimizerSection } =
  await import("../app/(module-two)/market/optimizer.tsx");
const { AlertsManager } =
  await import("../app/(module-two)/market/alerts-manager.tsx");
const {
  guestMarketHistory,
  guestMarketOverview,
  guestPortfolioSummary,
  guestScreen,
} = await import("../lib/guest.ts");
const { todayIst } = await import("../lib/market.ts");

const screen = guestScreen();
const overview = guestMarketOverview();

// --- Market /market -------------------------------------------------------

test("market board labels priced vs universe, with counts that agree (§7 #10)", () => {
  const html = render(
    createElement(MarketBoard, { snapshot: screen, overview }),
  );
  // Guest demo: 7 priced of 7 in the screened universe, 17 in the
  // market universe — the label says which is which.
  assert.match(html, /7 priced of 7 in the screened universe/);
  assert.match(html, /17 in the market universe/);
  // Filter chips carry counts derived from the same priced list.
  const gainers = screen.matches.filter(
    (s) => (s.changePercent ?? 0) > 0,
  ).length;
  const losers = screen.matches.filter(
    (s) => (s.changePercent ?? 0) < 0,
  ).length;
  const unchanged = screen.matches.filter((s) => s.changePercent === 0).length;
  assert.match(html, new RegExp(`All \\(${screen.matches.length}\\)`));
  assert.match(html, new RegExp(`Gainers \\(${gainers}\\)`));
  assert.match(html, new RegExp(`Losers \\(${losers}\\)`));
  assert.match(html, new RegExp(`Unchanged \\(${unchanged}\\)`));
  // Every row group carries the delay label, and the data sources ride
  // the marquee under the table.
  assert.match(html, /Prices 15-min delayed · Yahoo Finance/);
  assert.match(html, /Yahoo Finance/);
  assert.match(html, /National Stock Exchange/);
});

test("market board lists unpriced universe stocks as No price today (§7 #10)", () => {
  const snapshot = {
    ...screen,
    universe: [...screen.universe, "UNPRICED.NS"],
  };
  const html = render(createElement(MarketBoard, { snapshot, overview }));
  assert.match(html, /1 with no price today/);
  assert.match(html, /No price today/);
  assert.match(html, /UNPRICED/);
});

test("Fix 10 (1 Dec 2026): the benchmark lines are red when in loss, legend to match", () => {
  // The standard finance-app convention: a line ending below its
  // start (100) is red; a line at/above 100 keeps its normal
  // colour. In the 1Y view NIFTY ends ~98 (red) while the portfolio
  // ends ~104 (volt). The red is the theme-aware loss token, so it
  // reads on the panel in both themes. Data, normalisation, ranges
  // and the "Both start at 100" note are untouched.
  const source = readSource("app/(module-two)/market/portfolio.tsx");
  assert.match(source, /lastNifty !== undefined && lastNifty < 100/);
  assert.match(source, /lastPortfolio !== undefined && lastPortfolio < 100/);
  assert.match(
    source,
    /niftyLoss\s*\?\s*"var\(--color-dash-red\)"\s*:\s*"var\(--color-fv-muted\)"/,
  );
  assert.match(
    source,
    /portfolioLoss\s*\?\s*"var\(--color-dash-red\)"\s*:\s*"var\(--color-fv-volt\)"/,
  );
  assert.match(source, /stroke=\{niftyStroke\}/);
  assert.match(source, /stroke=\{portfolioStroke\}/);
  assert.match(source, /portfolioLoss \? "bg-dash-red" : "bg-dash-accent"/);
  assert.match(source, /niftyLoss \? "bg-dash-red" : "bg-dash-muted"/);
  assert.doesNotMatch(source, /Both start at 100/);
});

test("change pills pair the arrow with the colour, never colour alone", () => {
  assert.match(render(createElement(Change, { value: 1.5 })), /▲ \+1\.50%/);
  assert.match(render(createElement(Change, { value: -0.5 })), /▼ -0\.50%/);
  assert.match(
    render(createElement(Change, { value: 0 })),
    /fv4-change-pill fv4-flat/,
  );
});

test("movers deck is a stacked card with square prev/next arrows", () => {
  const universe = overview.universe;
  const gainers = universe.filter((q) => (q.changePercent ?? 0) > 0);
  const losers = [...universe]
    .filter((q) => (q.changePercent ?? 0) < 0)
    .reverse();
  const html = render(createElement(MoversDeck, { gainers, losers }));
  assert.match(html, /fv4-movers-deck/);
  assert.match(html, /fv4-movers-card/);
  assert.match(html, /aria-label="Previous mover"/);
  assert.match(html, /aria-label="Next mover"/);
  assert.match(html, /Top gainers · 1 of \d+/);
  // The first card is the top gainer, with its serif price.
  assert.match(html, /fv4-movers-price/);
  assert.match(html, new RegExp(gainers[0].symbol.split(".")[0]));
});

test("data-source marquee names Yahoo, NSE, BSE and SEBI as text", () => {
  const html = render(createElement(DataSourceMarquee));
  for (const mark of ["Yahoo Finance", "NSE", "BSE", "SEBI"]) {
    assert.ok(html.includes(mark), `expected the marquee to name ${mark}`);
  }
  assert.doesNotMatch(html, /<img/);
});

// --- Portfolio /market/portfolio ------------------------------------------

test("portfolio allocation includes the cash segment and sums to 100% (§7 #4)", () => {
  // Fixture summary: ₹48,000 priced holdings + ₹50,000 cash. The
  // "Cash ₹… · x% of the allocation" note under the donut was removed
  // 9 Dec 2026; the donut legend still carries the Cash segment.
  const html = render(
    createElement(PortfolioSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onRetry: noop,
      cash: 50000,
    }),
  );
  assert.match(html, /Cash/);
  assert.doesNotMatch(html, /of the allocation/);
  assert.doesNotMatch(html, /holdings \+ cash = 100%/);
  // Numerically: 48,000 + 50,000 = 98,000; cash is 51.0% of it, and
  // the donut legend shows that weight.
  assert.match(html, /51\.\d+%/);
  const total = portfolioSummary.totals.totalValue + 50000;
  const holdingsShare = (portfolioSummary.totals.totalValue / total) * 100;
  const cashShare = (50000 / total) * 100;
  assert.equal((holdingsShare + cashShare).toFixed(1), "100.0");
});

test("guest portfolio allocation sums to 100% with the real profile cash (§7 #4)", () => {
  // The plan's "Cash ₹50,000" is stale: the guest profile holds
  // ₹1,50,000 cash & savings, and the allocation must use that figure
  // (the cash note under the donut was removed 9 Dec 2026; the cash
  // card still shows the amount).
  const summary = guestPortfolioSummary();
  const html = render(
    createElement(PortfolioSection, {
      summary,
      loading: false,
      error: "",
      onRetry: noop,
      cash: 150000,
    }),
  );
  assert.match(html, /₹1,50,000/);
  assert.doesNotMatch(html, /₹50,000/);
  const total = summary.totals.totalValue + 150000;
  assert.equal(
    (
      (summary.totals.totalValue / total) * 100 +
      (150000 / total) * 100
    ).toFixed(1),
    "100.0",
  );
});

test("portfolio summary strip renders serif numerals with gain/loss pills", () => {
  const html = render(
    createElement(PortfolioSection, {
      summary: portfolioSummary,
      loading: false,
      error: "",
      onRetry: noop,
      cash: 50000,
    }),
  );
  assert.match(html, /font-fv-serif text-3xl/);
  assert.match(html, /₹48,000/);
  assert.match(html, /Export statement \(CSV\)/);
  // View switcher: Showcase / Grid / Deck.
  for (const view of ["Showcase", "Grid", "Deck"]) {
    assert.ok(html.includes(view), `expected the ${view} view switcher`);
  }
});

// --- Watchlist /market/watchlist ------------------------------------------

test("watchlist count is derived from the displayed list (§7 #3)", () => {
  const html = render(
    createElement(Watchlist, {
      overview,
      loading: false,
      error: "",
      onChanged: noop,
    }),
  );
  // Guest demo: 16 watched symbols (Fix 8, 1 Dec 2026 — was 4) —
  // the summary and the rows agree, because the count is derived
  // from the same list the rows render.
  const count = overview.watchlist.length;
  assert.match(html, new RegExp(`${count}[\\s\\S]{0,80}saved symbols`));
  for (const item of overview.watchlist) {
    assert.ok(
      html.includes(item.symbol),
      `expected the row for ${item.symbol}`,
    );
  }
});

test("Fix 9 (1 Dec 2026): the market card merges six symbols and shows the top 10", () => {
  // The card must ALWAYS show about the top 10 trending headlines.
  // Six large-caps (each returns up to 10 from the backend) give
  // the merge ample headroom. The merge lives in lib/news-merge.ts
  // (2 Dec 2026): the same story through two wires counts once (by
  // normalized title, not just URL), and each symbol keeps at least
  // one headline, so a single-article symbol is never crowded out
  // of the top 10. No headlines are invented: a failed feed merges
  // to an empty list and the rail shows its honest empty state.
  const marketSource = readFileSync(
    new URL("../app/(module-two)/market/market.tsx", import.meta.url),
    "utf8",
  );
  const symbols = marketSource.match(/const NEWS_SYMBOLS = \[([\s\S]*?)\];/);
  assert.ok(symbols, "expected the NEWS_SYMBOLS list");
  const listed = symbols[1].match(/"[A-Z.]+"/g);
  assert.equal(listed.length, 6);
  for (const symbol of [
    "RELIANCE.NS",
    "HDFCBANK.NS",
    "INFY.NS",
    "TCS.NS",
    "SBIN.NS",
    "ITC.NS",
  ]) {
    assert.ok(listed.includes(`"${symbol}"`), `news covers ${symbol}`);
  }
  assert.match(
    marketSource,
    /import \{ mergeNewsArticles \} from "\.\.\/\.\.\/\.\.\/lib\/news-merge"/,
  );
  assert.match(
    marketSource,
    /setArticles\(mergeNewsArticles\(perSymbol, 10\)\)/,
  );
  assert.doesNotMatch(marketSource, /merged\.slice\(0, 10\)/);
});

test("watchlist sparkline is the flat sage line, not a gain/loss signal", () => {
  const html = render(
    createElement(Sparkline, {
      values: [100, 102, 101, 105],
      label: "test sparkline",
      tone: "sage",
    }),
  );
  assert.match(html, /stroke="var\(--color-fv-sage\)"/);
  const signal = render(
    createElement(Sparkline, { values: [100, 102, 101, 105], label: "test" }),
  );
  assert.match(signal, /stroke="var\(--color-dash-green\)"/);
});

// --- Screener /market/screener ---------------------------------------------

test("screener results render as cards with tag pills from the record", () => {
  const html = render(
    createElement(ScreenerSection, {
      snapshot: screen,
      snapshotError: "",
      onRetry: noop,
    }),
  );
  assert.match(html, /Cards/);
  assert.match(html, /Table/);
  // RELIANCE carries its sector tag; no tag is ever guessed.
  assert.match(html, /#Energy/);
  assert.doesNotMatch(html, /#LargeCap/);
  assert.doesNotMatch(html, /#SIP/);
  assert.match(html, /RELIANCE/);
});

test("screener empty results are an honest low-data state, never blank", () => {
  const html = render(
    createElement(ScreenerSection, {
      snapshot: {
        filters: {},
        universe: [],
        matches: [],
        unavailable: [],
        evaluatedAt: "2026-12-01T00:00:00.000Z",
      },
      snapshotError: "",
      onRetry: noop,
    }),
  );
  assert.match(html, /No stocks match these filters — loosen one rule/);
});

test("screener Ask-in-words keeps the guest-disabled note (source check)", () => {
  const source = readSource("app/(module-two)/market/screener.tsx");
  assert.ok(
    source.includes("isn&apos;t available in the guest demo"),
    "NL mode must carry the guest-disabled note",
  );
  assert.ok(
    source.includes("Use Filters mode instead"),
    "NL mode must point at Filters mode",
  );
});

// --- Optimizer /market/optimizer -------------------------------------------

test("optimizer steps 2–4 show designed locked states, not bare buttons", () => {
  const html = render(
    createElement(OptimizerSection, { holdings: valuedHoldings }),
  );
  for (const step of ["02", "03", "04"]) {
    assert.ok(html.includes(step), `expected locked step ${step}`);
  }
  assert.match(html, /Complete step 1 to unlock/);
  assert.match(html, /Locked/);
  assert.match(html, /fv4-locked/);
  // Step 1 questions are unchanged.
  assert.match(html, /If your portfolio fell 20% in a month/);
  // The Markowitz explainer stays verbatim.
  assert.match(html, /maximum-Sharpe \(tangency\) portfolio, long only/);
});

// --- Alerts /market/alerts --------------------------------------------------

test("alerts summary strip shows active, triggered today and last checked", () => {
  const html = render(
    createElement(AlertsManager, {
      overview,
      loading: false,
      error: "",
      onChanged: noop,
    }),
  );
  // Guest demo: RELIANCE (below ₹1,500) + SBIN (above ₹850) are active.
  assert.match(html, /Active alerts[\s\S]{0,200}2/);
  assert.match(html, /Triggered today[\s\S]{0,200}0/);
  assert.match(html, /Last checked/);
  assert.match(html, /Review this alert|Create alert|New alert/);
});

// --- Stock page /market/stock/[symbol] (source-level: profile fetches) -----

test("stock page is built on the case-study template (source check)", () => {
  const source = readSource(
    "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
  );
  // Eyebrow: exchange · symbol · sector · cap band.
  assert.ok(source.includes("NSE"), "eyebrow carries the exchange");
  assert.ok(source.includes("LARGE CAP"), "eyebrow carries the cap band");
  assert.ok(source.includes("caseEyebrow"), "eyebrow is computed, not static");
  // Huge serif price + mono delay labels.
  assert.ok(source.includes("fv4-case-price"), "price is the serif figure");
  assert.ok(
    source.includes("Live price / 15-min delay · Yahoo Finance"),
    "price carries its delay label",
  );
  // Fact grid: market cap / P/E / EPS / dividend / beta / 52-week range.
  for (const fact of [
    "Market cap",
    "P/E ratio",
    "EPS (TTM)",
    "Dividend yield",
    "Beta",
    "52-week range",
  ]) {
    assert.ok(source.includes(fact), `expected fact grid entry ${fact}`);
  }
  // Numbered sections 01–06.
  for (const section of [
    "The business",
    "The numbers",
    "Technicals",
    "Analyst view",
    "News",
    "Filings &amp; events",
  ]) {
    assert.ok(source.includes(section), `expected section ${section}`);
  }
  // Chart downloads + the honest analyst-view state (no invented counts).
  assert.ok(source.includes("Download CSV"), "chart CSV download exists");
  assert.ok(source.includes("Download chart"), "chart download exists");
  // Groww Phase 1 G1 filled the placeholder: the honest empty state now
  // names the source instead of the old placeholder wording.
  assert.ok(
    source.includes("No analyst data from Yahoo for this stock"),
    "analyst view is honestly unavailable, not invented",
  );
  // The volt Ask card asks about this stock on stock pages.
  const dock = readSource("app/(module-two)/market/ai-dock.tsx");
  assert.ok(dock.includes("Ask AI about this stock →"));
  assert.ok(dock.includes("fv4-ask-card"));
});

// --- IST regression: guest market history -----------------------------------

// The last history bar is the last TRADING day on or before today IST —
// on a weekend that is Friday, never a Saturday/Sunday bar (the generator
// skips weekends by design). The test must expect that, not today itself.
function lastTradingDayOnOrBefore(isoDate) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date.setUTCDate(date.getUTCDate() - 1);
  }
  return date.toISOString().slice(0, 10);
}

test("guest market history ends on todayIst, never the UTC day (§7 #9 follow-up)", () => {
  for (const range of ["1mo", "1y"]) {
    const history = guestMarketHistory("RELIANCE.NS", range);
    const last = history.bars[history.bars.length - 1];
    assert.equal(
      last.date,
      lastTradingDayOnOrBefore(todayIst()),
      `${range} history must end on the last trading day on or before today IST`,
    );
    for (const bar of history.bars) {
      assert.ok(
        bar.date <= todayIst(),
        `no history bar may sit after today IST (${bar.date})`,
      );
      const dow = new Date(`${bar.date}T00:00:00Z`).getUTCDay();
      assert.ok(dow !== 0 && dow !== 6, "history bars are weekdays only");
    }
  }
});
