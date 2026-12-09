import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const { BreadthPanel } =
  await import("../app/(module-two)/market/overview-panels.tsx");
const { MarketBoard } =
  await import("../app/(module-two)/market/market-board.tsx");

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

// Live-like breadth (30 Nov 2026): 17 of the 50-symbol universe priced,
// all 17 advancing — the case the live walkthrough paraphrased as
// "17 of 17 advancing" with no denominator on the advancing count.
const liveBreadth = {
  advancing: 17,
  declining: 0,
  unchanged: 0,
  priced: 17,
  total: 50,
  advanceDeclineRatio: null,
};
const liveUniverseLabel = "NIFTY 50 universe (50 constituents, Nov 2026 list)";

test("BreadthPanel labels every count by what it counts (L3)", () => {
  const html = render(
    createElement(BreadthPanel, {
      breadth: liveBreadth,
      universeLabel: liveUniverseLabel,
    }),
  );
  assert.match(html, /17 of 50 universe stocks priced/);
  assert.match(html, /17 advancing of 17 priced/);
  assert.match(html, /0 declining of 17 priced/);
  assert.match(html, /0 unchanged of 17 priced/);
  assert.match(
    html,
    /Breadth covers NIFTY 50 universe \(50 constituents, Nov 2026 list\), not just your watchlist\./,
  );
  // Without a label the panel falls back to the NIFTY 50 wording.
  const fallback = render(
    createElement(BreadthPanel, { breadth: liveBreadth }),
  );
  assert.match(fallback, /Breadth covers the NIFTY 50 universe/);
});

function screenedStock(symbol, price) {
  return {
    symbol,
    name: symbol,
    fiftyTwoWeekHigh: price * 1.2,
    fiftyTwoWeekLow: price * 0.8,
    currency: "INR",
    fetchedAt: "2026-11-30T09:24:00.000Z",
    price,
    changePercent: 1.5,
    marketCap: 100000,
    trailingPE: 20,
    sector: "Energy",
    rsi14: 55,
    sma20: price,
    sma50: price,
    change1moPercent: 2,
    stale: false,
    volume: 1000000,
  };
}

test("MarketBoard states the screened universe behind the table count (L3)", () => {
  const symbols = [
    "RELIANCE.NS",
    "TCS.NS",
    "HDFCBANK.NS",
    "INFY.NS",
    "SBIN.NS",
    "ITC.NS",
    "TATAMOTORS.NS",
  ];
  const html = render(
    createElement(MarketBoard, {
      snapshot: {
        filters: {},
        universe: symbols,
        matches: symbols.map((symbol, i) => screenedStock(symbol, 1000 + i)),
        unavailable: [],
        evaluatedAt: "2026-11-30T09:24:00.000Z",
        universeLabel: liveUniverseLabel,
      },
      overview: {
        breadth: liveBreadth,
        universe: [],
        universeLabel: liveUniverseLabel,
        universeSize: 50,
        sectors: [
          {
            sector: "Energy",
            count: 7,
            advancing: 7,
            declining: 0,
            unchanged: 0,
            avgChangePercent: 1.5,
          },
        ],
      },
    }),
  );
  assert.match(html, /7 priced of 7 in the screened universe/);
  assert.doesNotMatch(html, /7 of 7 stocks priced/);
  assert.match(html, /17 advancing of 17 priced/);
});

test("MarketToday labels the homepage breadth with priced and tracked counts (L3)", () => {
  // MarketToday fetches in an effect, so its copy is asserted at the
  // source: the denominator must be the watchlist size, with the
  // priced count stated separately.
  const root = path.dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(
    path.join(root, "../components/landing-market.tsx"),
    "utf8",
  );
  assert.ok(
    source.includes("{tracked} tracked stocks priced"),
    "homepage breadth must state priced of tracked",
  );
  assert.ok(
    source.includes("of ${tracked} tracked stocks priced`"),
    "the breadth aria label must state priced of tracked",
  );
  assert.ok(
    source.includes("const tracked = data.watchlist.length"),
    "tracked must be the watchlist size, not the priced count",
  );
  assert.ok(
    !source.includes("declining of {total} tracked"),
    "the old copy labelled the priced count as the tracked count",
  );
});

function universeQuote(symbol, changePercent, volume) {
  return {
    symbol,
    name: symbol,
    price: 1000,
    previousClose: 990,
    change: 10,
    changePercent,
    currency: "INR",
    sector: "Energy",
    volume,
    fetchedAt: "2026-11-30T09:24:00.000Z",
    stale: false,
  };
}

function boardHtml({ matches, universe }) {
  return render(
    createElement(MarketBoard, {
      snapshot: {
        filters: {},
        universe: matches.map((s) => s.symbol),
        matches,
        unavailable: [],
        evaluatedAt: "2026-11-30T09:24:00.000Z",
        universeLabel: liveUniverseLabel,
      },
      overview: {
        breadth: liveBreadth,
        universe,
        universeLabel: liveUniverseLabel,
        universeSize: 50,
        sectors: [],
      },
    }),
  );
}

test("Phase 3 L4: Volume ranks Most active; the slim /market table has no Volume column", () => {
  const html = boardHtml({
    matches: [screenedStock("RELIANCE.NS", 2900)],
    universe: [universeQuote("RELIANCE.NS", 1.5, 5_000_000)],
  });
  // Volume column removed from /market 9 Dec 2026 (slim table).
  assert.doesNotMatch(html, /data-label="Volume"/);
  // "Most active" ranks by that volume.
  const mostActive = html.slice(html.indexOf("Most active"));
  assert.match(mostActive, /RELIANCE/);
  assert.match(mostActive, /vol 50,00,000/);
});

test("Phase 3 L4: missing volume is an honest label, and Most active explains itself", () => {
  const noVolume = screenedStock("RELIANCE.NS", 2900);
  delete noVolume.volume;
  const html = boardHtml({
    matches: [noVolume],
    universe: [universeQuote("RELIANCE.NS", 1.5, undefined)],
  });
  // No Volume column on the slim /market table at all.
  assert.doesNotMatch(html, /Volume unavailable/);
  // Most active is empty because no quote carries a volume — and says why.
  const mostActive = html.slice(
    html.indexOf("Most active"),
    html.indexOf("All stocks"),
  );
  assert.match(
    mostActive,
    /No volume data in these quotes, so the most-active ranking can&#x27;t be built\./,
  );
  assert.doesNotMatch(mostActive, /RELIANCE/);
  assert.doesNotMatch(mostActive, /<ol>/);
});

test("Phase 3: movers Deck steps through the same gainers and losers as the list", () => {
  const universe = [
    universeQuote("RELIANCE.NS", 1.5, 5_000_000),
    universeQuote("TCS.NS", 0.5, 1_000_000),
    universeQuote("SBIN.NS", -0.5, 9_000_000),
  ];
  const list = boardHtml({
    matches: universe.map((q) => screenedStock(q.symbol, 1000)),
    universe,
  });
  assert.match(list, /Top gainers/);
  assert.match(list, /Top losers/);
  const deck = render(
    createElement(MarketBoard, {
      snapshot: {
        filters: {},
        universe: universe.map((q) => q.symbol),
        matches: universe.map((q) => screenedStock(q.symbol, 1000)),
        unavailable: [],
        evaluatedAt: "2026-11-30T09:24:00.000Z",
        universeLabel: liveUniverseLabel,
      },
      overview: {
        breadth: liveBreadth,
        universe,
        universeLabel: liveUniverseLabel,
        universeSize: 50,
        sectors: [],
      },
      initialMoversView: "deck",
    }),
  );
  // Same data as the list: 2 gainers + 1 loser, first card is the top gainer.
  assert.match(deck, /Top gainers · 1 of 3/);
  assert.match(deck, /RELIANCE/);
  assert.match(deck, /aria-label="Next mover"/);
  assert.match(deck, /aria-label="Previous mover"/);
  // Most active stays visible below the deck, ranked by volume.
  const mostActive = deck.slice(deck.indexOf("Most active"));
  assert.match(mostActive, /SBIN/);
  assert.ok(mostActive.indexOf("SBIN") < mostActive.indexOf("RELIANCE"));
});
