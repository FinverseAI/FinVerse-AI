// Groww Phase 3 (P1) — G5/G6 dividends + earnings calendar, G7 day stats
// + pivots + volume comparison, G8 chart ranges, G9 peer depth, G11
// indices expansion, G13 portfolio dividend income, G15 headline-only
// news summaries. Source-level agreement checks (the repo's established
// pattern): the frontend renders the Phase 3 contracts, never invents
// numbers, and keeps honest empty states. No assertion here claims a
// summary is LLM-generated — G15 summaries are headline-only by
// contract, and the template fallback is shown as-is.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const { StockNewsSection } =
  await import("../app/(module-two)/market/stock/[symbol]/stock-news.tsx");

const render = (element) => renderToString(element);

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const profile = readSource(
  "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
);
const filings = readSource(
  "app/(module-two)/market/stock/[symbol]/stock-filings.tsx",
);
const stockNews = readSource(
  "app/(module-two)/market/stock/[symbol]/stock-news.tsx",
);
const overviewPanels = readSource(
  "app/(module-two)/market/overview-panels.tsx",
);
const benchmarks = readSource("app/(module-two)/market/benchmarks.tsx");
const portfolio = readSource("app/(module-two)/market/portfolio.tsx");
const marketLib = readSource("lib/market.ts");

const HEADLINE_ONLY_LABEL =
  "Summary of headline only — full article at publisher";

// Negative assertions must judge rendered copy, not doc comments: a
// comment explaining why something is absent ("GIFT NIFTY is
// deliberately absent", "a lazy AI summary") is not a rendered claim.
const stripComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

test("G5: Last dividend chip on the stock page, Events & dividends timeline in Filings & events", () => {
  assert.ok(
    profile.includes("Last dividend"),
    "stock page shows a Last dividend chip",
  );
  assert.ok(
    filings.includes("Events & dividends"),
    "Filings & events tab has an Events & dividends timeline",
  );
  // The timeline is a dividend timeline, not a fabricated corporate-
  // actions history: it reads dividend dates/values from the profile.
  assert.ok(filings.includes("Dividend"), "timeline renders Dividend entries");
});

test("G6: Next results chip on the stock page, live watchlist earnings on the overview", () => {
  assert.ok(
    profile.includes("Next results"),
    "stock page shows a Next results chip",
  );
  assert.ok(
    overviewPanels.match(/watchlist earnings/i),
    "overview rail has a live watchlist earnings section",
  );
  // Live, not the static curated calendar: the section reads earnings
  // dates per watchlist symbol.
  assert.ok(
    overviewPanels.includes("earningsDate") ||
      overviewPanels.includes("nextResults") ||
      overviewPanels.includes("Next results"),
    "watchlist earnings section reads live earnings dates",
  );
});

test("G7: day-stats row, classic pivot table, and volume comparison on the stock page", () => {
  assert.ok(
    profile.match(/Day stats|day-stats/i),
    "stock page has a day-stats row",
  );
  for (const stat of ["Open", "High", "Low", "Prev close", "Volume"]) {
    assert.ok(profile.includes(stat), `day-stats row shows ${stat}`);
  }
  assert.ok(profile.includes("Pivot"), "support & resistance pivot table");
  for (const level of ["R1", "R2", "S1", "S2"]) {
    assert.ok(profile.includes(level), `pivot table shows ${level}`);
  }
  assert.ok(
    profile.match(/20-day average|20d average|average volume/i),
    "volume comparison against the recent average",
  );
});

test("G8: historyRanges gains 3y; no 1d/1w intraday ranges", () => {
  const start = marketLib.indexOf("export const historyRanges");
  const end = marketLib.indexOf("];", start);
  assert.ok(start !== -1 && end !== -1, "historyRanges array found");
  const ranges = marketLib.slice(start, end);
  assert.ok(
    ranges.includes('"3y"'),
    "3y range is offered (daily bars, same history path)",
  );
  assert.ok(!ranges.includes('"1d"'), "no 1d intraday range");
  assert.ok(!ranges.includes('"1w"'), "no 1w intraday range");
  assert.ok(!ranges.includes('"1D"'), "no 1D range label");
  assert.ok(!ranges.includes('"1W"'), "no 1W range label");
});

test("G9: peer table has a P/B column, a 52-week range bar per row, and a Sector median footer", () => {
  const peersAt = profile.indexOf('aria-label="Peer comparison"');
  assert.ok(peersAt !== -1, "Peer comparison section found");
  const peerSection = profile.slice(peersAt, peersAt + 12000);
  assert.ok(peerSection.includes('"P/B"'), "peer table has a P/B column");
  assert.ok(
    peerSection.includes("RangeBar"),
    "peer rows render a 52-week range bar",
  );
  assert.ok(
    peerSection.includes("Sector median"),
    "peer table has a Sector median footer row",
  );
  assert.ok(
    profile.includes("This stock"),
    "the current stock stays highlighted in the peer table",
  );
});

test("G11: benchmarks render the expanded indices array, no GIFT NIFTY", () => {
  for (const symbol of ["^NSEMDCP50", "^NSMIDCP", "^IXIC"]) {
    assert.ok(benchmarks.includes(symbol), `benchmarks include ${symbol}`);
  }
  assert.ok(
    benchmarks.includes("indexCards.map"),
    "new indices render through the existing indexCards grid",
  );
  // No GIFT NIFTY *card*: check the symbol/name values in the array,
  // not the bare string — a comment explaining its absence is fine.
  const cardsStart = benchmarks.indexOf("const indexCards = [");
  const cardsEnd = benchmarks.indexOf("];", cardsStart);
  assert.ok(cardsStart !== -1 && cardsEnd !== -1, "indexCards array found");
  assert.ok(
    !benchmarks
      .slice(cardsStart, cardsEnd)
      .match(/symbol:\s*"[^"]*GIFT|name:\s*"[^"]*GIFT/i),
    "no GIFT NIFTY card in the indices array — its Yahoo symbol is unverified",
  );
});

test("G13: portfolio renders an estimated-annual-dividends card, nothing when null", () => {
  assert.ok(
    portfolio.includes("estimatedAnnualDividends"),
    "portfolio summary carries estimatedAnnualDividends",
  );
  assert.ok(
    portfolio.includes("Estimated annual dividends"),
    "dividend income card is labelled as estimated",
  );
  assert.ok(
    portfolio.match(
      /estimatedAnnualDividends !== null|estimatedAnnualDividends != null/,
    ),
    "card renders only when the estimate exists — nothing when null",
  );
});

test("G15: stock News tab calls the summarise mode lazily per headline and labels it headline-only", () => {
  assert.ok(
    stockNews.includes("/api/ai/explain-news"),
    "summaries go through /api/ai/explain-news",
  );
  assert.ok(
    stockNews.includes("summarise: true"),
    "summary request uses the summarise mode",
  );
  assert.ok(
    stockNews.includes("headline: article.title"),
    "summary request sends the headline, not an article body",
  );
  assert.ok(
    stockNews.includes(HEADLINE_ONLY_LABEL),
    "rendered summary carries the headline-only label",
  );
  // Lazy, one article at a time: a per-headline button, cached by
  // article URL — never a bulk fetch of all headlines at once.
  assert.ok(
    stockNews.includes("Summarise headline"),
    "each headline has its own Summarise button",
  );
  assert.ok(
    stockNews.includes("summaries[article.url]"),
    "summaries are cached per article URL in component state",
  );
  assert.ok(
    stockNews.includes("summarising[article.url]"),
    "in-flight state is tracked per article",
  );
  // Only a headline-only response renders as a summary.
  assert.ok(
    stockNews.includes("headlineOnly"),
    "response is gated on metrics.headlineOnly",
  );
  // The template fallback is shown as-is, never dressed up.
  assert.ok(
    stockNews.includes("summary.fallbackReason"),
    "fallback reason renders verbatim when the response is a template",
  );
  assert.ok(
    !stripComments(stockNews).match(/AI-generated|generated by AI|AI summary/i),
    "no wording presents the line as an AI-generated summary",
  );
});

test("G15: overview news rail calls the same summarise mode with the same label", () => {
  assert.ok(
    overviewPanels.includes("/api/ai/explain-news"),
    "rail summaries go through /api/ai/explain-news",
  );
  assert.ok(
    overviewPanels.includes("summarise: true"),
    "rail summary request uses the summarise mode",
  );
  assert.ok(
    overviewPanels.includes(HEADLINE_ONLY_LABEL),
    "rail summary carries the headline-only label",
  );
  assert.ok(
    !stripComments(overviewPanels).match(
      /AI-generated|generated by AI|AI summary/i,
    ),
    "rail never presents the line as an AI-generated summary",
  );
});

test("negative: no bonus/split history rendered anywhere", () => {
  for (const [name, source] of [
    ["stock-profile", profile],
    ["stock-filings", filings],
  ]) {
    assert.ok(
      !source.includes("bonusRatio") && !source.includes("splitRatio"),
      `${name} reads no bonus/split ratio history`,
    );
    assert.ok(
      !source.match(/kind:\s*"(Bonus|Split)"/),
      `${name} renders no Bonus/Split timeline entries`,
    );
    // "Bonus/split history" may appear only in honest notes — "is
    // unavailable" or "no … is rendered here" — never as a rendered
    // history heading or entry.
    for (const match of source.matchAll(/bonus\/split history/gi)) {
      const after = source.slice(
        match.index + match[0].length,
        match.index + match[0].length + 60,
      );
      assert.ok(
        /is unavailable|is rendered here/i.test(after),
        `${name} mentions bonus/split history only to say it is unavailable`,
      );
    }
  }
  assert.ok(
    filings.includes("Bonus/split history is unavailable"),
    "filings timeline says so honestly instead of inventing one",
  );
});

test("negative: no circuits or delivery % rendered", () => {
  assert.ok(
    !profile.match(/Lower circuit|Upper circuit/i),
    "no lower/upper circuit values — NSE-only, no Yahoo source",
  );
  assert.ok(
    !profile.match(/Delivery %/i),
    "no delivery % — NSE-only, no Yahoo source",
  );
});

test("render: StockNewsSection mounts in its loading state", () => {
  const html = render(createElement(StockNewsSection, { symbol: "RELIANCE" }));
  assert.match(html, /News &amp; sentiment/);
  assert.match(html, /Loading news…/);
});
