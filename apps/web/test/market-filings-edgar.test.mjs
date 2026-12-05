import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const { filingLinksOnlyNote, isUsTickerSymbol } =
  await import("../lib/filings.ts");
const { FilingsContent } =
  await import("../app/(module-two)/market/stock/[symbol]/stock-filings.tsx");

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

function block(status, entries = [], links = []) {
  return { status, entries, links };
}

const edgarLink = {
  label: "SEC EDGAR — Apple Inc. filings",
  url: "https://www.sec.gov/edgar/browse/?CIK=0000320193",
  source: "SEC EDGAR",
};

const aaplResponse = {
  symbol: "AAPL",
  nseSymbol: "AAPL",
  company: null,
  asOf: "2026-12-05T10:00:00.000Z",
  categories: {
    "annual-reports": block(
      "live",
      [
        {
          title: "10-K — Annual report",
          date: "2025-10-31",
          source: "SEC EDGAR",
          url: "https://www.sec.gov/Archives/edgar/data/320193/000032019325000108/aapl-20250927.htm",
          documentType: "10k",
        },
      ],
      [edgarLink],
    ),
    "quarterly-results": block(
      "live",
      [
        {
          title: "10-Q — Quarterly report",
          date: "2025-07-31",
          source: "SEC EDGAR",
          url: "https://www.sec.gov/Archives/edgar/data/320193/000032019325000073/aapl-20250628.htm",
          documentType: "10q",
        },
      ],
      [edgarLink],
    ),
    "investor-presentations": block("links-only", [], [edgarLink]),
    announcements: block(
      "live",
      [
        {
          title: "8-K — Current report",
          date: "2025-05-02",
          source: "SEC EDGAR",
          url: "https://www.sec.gov/Archives/edgar/data/320193/000032019325000098/aapl-20250502.htm",
          documentType: "8k",
        },
      ],
      [edgarLink],
    ),
    drhp: block(
      "links-only",
      [],
      [
        {
          label: "SEBI — public issues & offer documents (DRHP/RHP)",
          url: "https://www.sebi.gov.in/filings/public-issues.html",
          source: "SEBI",
        },
      ],
    ),
    ratings: block("links-only", [], []),
  },
};

test("isUsTickerSymbol accepts US tickers and rejects Indian symbols", () => {
  assert.equal(isUsTickerSymbol("AAPL"), true);
  assert.equal(isUsTickerSymbol("BRK.B"), true);
  assert.equal(isUsTickerSymbol("RELIANCE.NS"), false);
  assert.equal(isUsTickerSymbol("500180.BO"), false);
  assert.equal(isUsTickerSymbol("^NSEI"), false);
});

test("filingLinksOnlyNote names the missing API for Indian reports", () => {
  assert.equal(
    filingLinksOnlyNote("annual-reports", "HDFCBANK.NS"),
    "NSE/BSE annual reports are links only — no free API.",
  );
  assert.equal(
    filingLinksOnlyNote("quarterly-results", "RELIANCE"),
    "NSE/BSE quarterly results are links only — no free API.",
  );
  assert.equal(filingLinksOnlyNote("announcements", "HDFCBANK.NS"), null);
  assert.equal(filingLinksOnlyNote("annual-reports", "AAPL"), null);
});

test("FilingsContent renders real EDGAR filings for a US stock", () => {
  // The default tab is Announcements, so the 8-K entry renders here;
  // the 10-K / 10-Q entries render on their own tabs the same way.
  const html = render(createElement(FilingsContent, { data: aaplResponse }));
  assert.match(html, /8-K — Current report/);
  assert.match(html, /2 May 2025/);
  assert.match(html, /SEC EDGAR/);
  assert.match(
    html,
    /https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/320193\/000032019325000098\/aapl-20250502\.htm/,
  );
  assert.match(html, /Filings for US stocks come from SEC EDGAR/);
  assert.doesNotMatch(html, /NSE\/BSE annual reports are links only/);
});
