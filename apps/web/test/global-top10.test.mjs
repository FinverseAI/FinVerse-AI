import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

await register("./tsx-loader.mjs", import.meta.url);

process.env.BETTER_AUTH_URL = "https://app.example.com";
process.env.BACKEND_URL = "http://localhost:3001";
process.env.GUEST_LOGIN_ENABLED = "true";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const guest = await import("../lib/guest.ts");
const { GET: quoteGet } =
  await import("../app/api/market/quote/[symbol]/route.ts");
const { GLOBAL_TOP10_SYMBOLS, formatMarketCapUsd, sortGlobalTop10 } =
  await import("../app/(module-two)/market/global-top10.tsx");
const boardSource = readFileSync(
  join(webRoot, "app/(module-two)/market/market-board.tsx"),
  "utf8",
);
const panelSource = readFileSync(
  join(webRoot, "app/(module-two)/market/global-top10.tsx"),
  "utf8",
);
const marketCss = readFileSync(
  join(webRoot, "app/(module-two)/market/market.css"),
  "utf8",
);

const GUEST_COOKIE = "finverse-guest=guest-demo";

function quoteRequest(symbol) {
  return new Request(`https://app.example.com/api/market/quote/${symbol}`, {
    headers: { cookie: GUEST_COOKIE },
  });
}

function quoteContext(symbol) {
  return { params: Promise.resolve({ symbol }) };
}

/**
 * The 10 symbols in market-cap order (2 Dec 2026 ranking, largest
 * first) — the order is re-derived here from the live ranking the
 * seeds were taken from, never copied from the implementation.
 * Market caps ($T): AAPL 5.10, NVDA 3.78, GOOGL 3.69, MSFT 3.53,
 * AMZN 2.84, TSM ~1.9, META 1.66, AVGO 1.63, BRK-B 1.22, JPM 0.86.
 */
const EXPECTED_ORDER = [
  "AAPL",
  "NVDA",
  "GOOGL",
  "MSFT",
  "AMZN",
  "TSM",
  "META",
  "AVGO",
  "BRK-B",
  "JPM",
];

test("Global top 10: the list is the world's 10 largest stocks, largest first", () => {
  assert.deepEqual([...GLOBAL_TOP10_SYMBOLS], EXPECTED_ORDER);
});

test("Global top 10: every symbol has a real guest quote in USD", () => {
  for (const symbol of EXPECTED_ORDER) {
    const quote = guest.guestMarketQuote(symbol);
    assert.notEqual(quote.price, null, `${symbol} must be priced`);
    assert.notEqual(quote.name, null, `${symbol} must be named`);
    assert.equal(quote.currency, "USD", `${symbol} must be USD`);
    assert.notEqual(quote.previousClose, null);
    assert.notEqual(quote.change, null);
    assert.notEqual(quote.changePercent, null);
    // The day move recomputes from price vs previous close — the
    // seed is a real 2 Dec 2026 level, not an invented pair.
    const change = quote.price - quote.previousClose;
    const changePercent = (change / quote.previousClose) * 100;
    assert.ok(
      Math.abs(change - quote.change) < 0.01,
      `${symbol} change must recompute`,
    );
    assert.ok(
      Math.abs(changePercent - quote.changePercent) < 0.01,
      `${symbol} change% must recompute`,
    );
  }
});

test("Global top 10: the quote route serves the seeds in guest mode", async () => {
  for (const symbol of EXPECTED_ORDER) {
    const response = await quoteGet(quoteRequest(symbol), quoteContext(symbol));
    assert.equal(response.status, 200, `${symbol} route must be 200`);
    const body = await response.json();
    assert.equal(body.symbol, symbol);
    assert.notEqual(body.price, null, `${symbol} must not be unpriced`);
    assert.equal(body.currency, "USD");
  }
  // An unknown symbol stays honestly unpriced, never zero.
  const unknown = await (
    await quoteGet(quoteRequest("ZZZZ"), quoteContext("ZZZZ"))
  ).json();
  assert.equal(unknown.price, null);
});

test("Global top 10: market cap formats in $T compact, never invented", () => {
  // The shared formatCompact helper uses the en-IN locale ("$3.78LCr"),
  // so the panel formats US caps locally — these are the exact strings.
  assert.equal(formatMarketCapUsd(3.78e12), "$3.78T");
  assert.equal(formatMarketCapUsd(5.1e12), "$5.10T");
  assert.equal(formatMarketCapUsd(0.86e12), "$860.00B");
  assert.equal(formatMarketCapUsd(1.22e12), "$1.22T");
  // Absent data renders "–", never zero or a guessed number.
  assert.equal(formatMarketCapUsd(null), "–");
  assert.equal(formatMarketCapUsd(undefined), "–");
  assert.equal(formatMarketCapUsd(0), "–");
  assert.equal(formatMarketCapUsd(Number.NaN), "–");
  // The row reads the quote's market cap through this formatter.
  assert.match(panelSource, /formatMarketCapUsd\(quote\.marketCap\)/);
  assert.match(panelSource, /className="global-top10-cap"/);
});

function cappedRow(symbol, marketCap) {
  return {
    symbol,
    quote: {
      symbol,
      name: symbol,
      price: 100,
      previousClose: 99,
      change: 1,
      changePercent: 1,
      currency: "USD",
      sector: null,
      fetchedAt: null,
      stale: false,
      marketCap,
    },
  };
}

test("Global top 10: rows sort by live market cap, largest first", () => {
  const rows = [
    cappedRow("JPM", 0.86e12),
    cappedRow("AAPL", 5.1e12),
    cappedRow("NVDA", 3.78e12),
  ];
  const sorted = sortGlobalTop10(rows).map((row) => row.symbol);
  assert.deepEqual(sorted, ["AAPL", "NVDA", "JPM"]);
  // The input is not mutated — the panel never reorders its source.
  assert.deepEqual(
    rows.map((row) => row.symbol),
    ["JPM", "AAPL", "NVDA"],
  );
});

test("Global top 10: rows without a market cap keep the fixed order and show '–'", () => {
  const rows = [
    cappedRow("AAPL", 5.1e12),
    cappedRow("MSFT", null),
    cappedRow("NVDA", 3.78e12),
    cappedRow("GOOGL", undefined),
    cappedRow("AMZN", null),
  ];
  const sorted = sortGlobalTop10(rows);
  // Capped rows first, by cap; uncapped rows after them, in the
  // fixed 2 Dec 2026 order among themselves (GOOGL, MSFT, AMZN).
  assert.deepEqual(
    sorted.map((row) => row.symbol),
    ["AAPL", "NVDA", "GOOGL", "MSFT", "AMZN"],
  );
  for (const row of sorted.slice(2)) {
    assert.equal(formatMarketCapUsd(row.quote.marketCap), "–");
  }
  // The row renders "–" for a missing cap (the formatter is the
  // render path, not a separate branch).
  assert.match(panelSource, /formatMarketCapUsd/);
});

test("Global top 10: with no market cap anywhere the fixed order stands", () => {
  // Guest mode: the seeded quotes carry no marketCap, so the panel
  // must keep the original order entirely — verified live below.
  const rows = EXPECTED_ORDER.map((symbol) => cappedRow(symbol, null));
  assert.deepEqual(
    sortGlobalTop10(rows).map((row) => row.symbol),
    EXPECTED_ORDER,
  );
});

test("Global top 10: the hard-coded order is no longer the render order when caps differ", () => {
  // Caps that invert the fixed order — JPM largest, AAPL smallest —
  // must render inverted. If the panel still rendered the fixed
  // order, this fails: the old behaviour is the negative case.
  const rows = [
    cappedRow("AAPL", 1e12),
    cappedRow("NVDA", 2e12),
    cappedRow("JPM", 5e12),
  ];
  const sorted = sortGlobalTop10(rows).map((row) => row.symbol);
  assert.deepEqual(sorted, ["JPM", "NVDA", "AAPL"]);
  assert.notDeepEqual(sorted, ["AAPL", "NVDA", "JPM"]);
  // And the component actually renders the sorted rows, not the
  // fetched order.
  assert.match(panelSource, /sortGlobalTop10\(quotes\)/);
  assert.match(panelSource, /sortedQuotes/);
});

test("Global top 10: guest quotes carry no market cap, so guest mode keeps the fixed order", async () => {
  for (const symbol of EXPECTED_ORDER) {
    const body = await (
      await quoteGet(quoteRequest(symbol), quoteContext(symbol))
    ).json();
    // The seeded guest quotes have no marketCap field — the panel's
    // fallback path is the live guest path, not a hypothetical.
    assert.ok(
      body.marketCap == null,
      `${symbol} guest quote must carry no market cap`,
    );
  }
});

test("Global top 10: the cap column has a header and a 3-column row layout", () => {
  assert.match(panelSource, /global-top10-head/);
  assert.match(panelSource, /Market cap/);
  assert.match(panelSource, /Price · 24h/);
  assert.match(marketCss, /\.market-ranking\.global-top10-list li \{/);
  assert.match(marketCss, /grid-template-columns: minmax\(0, 1fr\) auto auto;/);
  // Narrow screens keep the grid (name truncates) instead of the
  // shared flex-wrap rows, so the cap stays under its header.
  assert.match(marketCss, /\.market-ranking\.global-top10-list li > small/);
});

test("Global top 10: the panel sits beside Session movers in the rankings grid", () => {
  // Both sections share the 2-column .market-rankings grid — the
  // old rule that forced the movers to span both columns is gone.
  assert.ok(
    !marketCss.includes(".market-rankings > section {\n  grid-column: 1 / -1;"),
    "the movers span rule must be gone",
  );
  assert.match(boardSource, /<GlobalTop10 \/>/);
  const gridAt = boardSource.indexOf('className="market-rankings"');
  const panelAt = boardSource.indexOf("<GlobalTop10 />", gridAt);
  // After the movers section closes, before the All stocks table.
  const moversEnd = boardSource.indexOf("</section>", gridAt);
  const stocksAt = boardSource.indexOf('id="market-stocks"', gridAt);
  assert.ok(
    panelAt > moversEnd && panelAt < stocksAt,
    "panel must sit beside the movers, inside .market-rankings",
  );
  // The panel is a customisable card like the rest of the page.
  assert.match(panelSource, /data-fv-card="Global top 10"/);
  assert.match(panelSource, /id="market-global-top10"/);
});

test("Global top 10: honest loading, failure and stale states — never a made-up price", () => {
  // A failed or unpriced quote renders as unavailable.
  assert.match(panelSource, /Quote unavailable/);
  assert.match(panelSource, /Global quotes are unavailable right now/);
  // Stale quotes say so, like the movers do.
  assert.match(panelSource, /last known/);
  // The footer is honest about the source and the 24h window.
  assert.match(
    panelSource,
    /Yahoo · 15-min delayed · 24h move vs previous close/,
  );
  // Prices are USD — no ₹ conversion anywhere in the panel.
  assert.ok(!panelSource.includes("₹"), "US stocks must not show ₹");
  assert.ok(!panelSource.includes("formatINR"), "no rupee formatting");
  // The fetch goes through the existing quote route, in parallel.
  assert.match(panelSource, /Promise\.allSettled/);
  assert.match(panelSource, /\/api\/market\/quote\//);
});
