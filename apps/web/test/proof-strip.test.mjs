import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const guest = await import("../lib/guest.ts");
const proofStats = await import("../lib/proof-stats.ts");
const { formatINR } = await import("../lib/money-format.ts");
const LandingPage = (await import("../app/(module-one)/landing-page.tsx"))
  .default;
// Fix 7 — the landing header carries the global AI chat FAB, which
// reads its open state from the provider the root layout renders.
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("proof-strip derivations are honest: XIRR, savings, bills, NIFTY", () => {
  const summary = guest.guestPortfolioSummary();
  const asOf = proofStats.todayIso();
  // XIRR is annualised over the holding period, so it drifts down as
  // the as-of date moves: 8.2% on 1 Dec 2026, 8.1% on 3 Dec. Pin the
  // value to the hand-checked as-of date — the same class of fix as
  // the NIFTY literal below, which went stale on 2 Dec. Bills stay on
  // today: their fixtures are relative to today by design.
  const xirr = proofStats.portfolioXirr(summary.holdings, "2026-12-01");
  assert.ok(xirr !== null, "expected the demo holdings to define an XIRR");
  // Hand-checked against the fixture flows (4 buys, current value at
  // the pinned as-of date): 8.2% on 1 Dec 2026. The rendered-page
  // assertions below still check the page shows the value computed
  // for today, so a fixture change moves both together.
  assert.equal(proofStats.formatPercent1(xirr.rate), "8.2%");
  assert.equal(xirr.firstBuyDate, "2025-08-21");
  assert.equal(summary.totals.totalInvested, 129700);
  assert.equal(summary.totals.totalValue, 139194.5);

  // IST month window: new Date() local parts are UTC on this VM
  // and slip a month behind the fixtures between 00:00-05:30 IST.
  const [istYear, istMonth] = proofStats.todayIso().split("-").map(Number);
  const savings = proofStats.monthSavings(
    guest.guestTransactions(),
    istYear,
    istMonth - 1,
  );
  assert.ok(savings !== null);
  assert.equal(savings.income, 90000);
  assert.equal(savings.expenses, 62143);
  assert.equal(proofStats.formatPercent1(savings.rate), "31.0%");

  const bills = proofStats.billsOnTime(guest.guestBills(), asOf);
  assert.equal(bills.due, 3);
  assert.equal(bills.paidOnTime, 2);

  // (Phase 4: the guest history window now ends on todayIst(), so the
  // 5-year series carries a bar dated exactly on the first buy date —
  // the NIFTY start close is that bar's 25,519.86, where the UTC-slipped
  // window used the next bar's 25,561.24.)
  const bars = guest.guestMarketHistory("^NSEI", "5y").bars;
  const nifty = proofStats.indexRangeReturn(bars, xirr.firstBuyDate);
  assert.ok(nifty !== null);
  // The NIFTY closes are date-dependent by design: the 5y series ends
  // on todayIst(), so its length (and the rescaled random walk) shifts
  // by a day — a literal pinned on 1 Dec (25,519.86) went stale on
  // 2 Dec. Pin the RULE instead: the start is the last trading bar on
  // or before the first buy date (the Phase 4 UTC-slip fix keeps that
  // bar in the window) and the end is the series' last bar; the
  // rendered-page assertions below still check the page shows the
  // computed return.
  const sorted = [...bars].sort((a, b) => a.date.localeCompare(b.date));
  const expectedStart = [...sorted]
    .reverse()
    .find((bar) => bar.date <= xirr.firstBuyDate);
  assert.ok(expectedStart, "expected a bar on or before the first buy");
  assert.equal(nifty.startDate, expectedStart.date);
  assert.equal(nifty.startClose, expectedStart.close);
  assert.equal(nifty.endDate, sorted.at(-1)?.date);
  assert.equal(nifty.endClose, sorted.at(-1)?.close);
  assert.equal(
    proofStats.formatSignedPercent1(nifty.returnPercent),
    proofStats.formatSignedPercent1(
      (nifty.endClose - nifty.startClose) / nifty.startClose,
    ),
  );
  assert.equal(
    proofStats.formatSignedPercent1(summary.totals.totalGainLossPercent / 100),
    "+7.3%",
  );
});

test("proof-stats return null instead of inventing a number", () => {
  assert.equal(proofStats.xirr([]), null);
  assert.equal(
    proofStats.xirr([
      { date: "2026-01-05", amount: -1000 },
      { date: "2026-02-05", amount: -1000 },
    ]),
    null,
  );
  assert.equal(proofStats.xirr([{ date: "2026-01-05", amount: 1000 }]), null);
  assert.equal(
    proofStats.portfolioXirr(
      [
        {
          id: "x",
          symbol: "RELIANCE.NS",
          name: null,
          sector: null,
          quantity: 1,
          buyPrice: 100,
          buyDate: "2026-01-05",
          currency: "INR",
          currentPrice: null,
          currentValue: null,
          investedValue: 100,
          gainLoss: null,
          gainLossPercent: null,
          fetchedAt: null,
          stale: false,
          priced: false,
        },
      ],
      "2026-11-30",
    ),
    null,
  );
  assert.equal(
    proofStats.monthSavings(
      [
        {
          id: "x",
          name: "Rent",
          category: "Rent",
          amount: -1000,
          date: "2026-11-02",
        },
      ],
      2026,
      10,
    ),
    null,
  );
  assert.deepEqual(
    proofStats.billsOnTime(
      [
        {
          id: "x",
          name: "Future bill",
          amount: 100,
          dueDate: "2026-12-05",
          autoPay: false,
          recurrence: null,
        },
      ],
      "2026-11-30",
    ),
    {
      paidOnTime: 0,
      due: 0,
      rows: [
        {
          name: "Future bill",
          amount: 100,
          dueDate: "2026-12-05",
          paidTotal: 0,
          status: "due",
        },
      ],
    },
  );
  assert.equal(proofStats.indexRangeReturn([], "2025-08-21"), null);
  assert.equal(
    proofStats.indexRangeReturn(
      [
        {
          date: "2026-11-30",
          open: 1,
          high: 1,
          low: 1,
          close: 100,
          volume: null,
        },
      ],
      "2025-08-21",
    ),
    null,
  );
});

test("the landing page renders the hero stats row from the fixtures", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  const preview = guest.guestAuthPreview();
  const summary = guest.guestPortfolioSummary();
  const xirr = proofStats.portfolioXirr(
    summary.holdings,
    proofStats.todayIso(),
  );
  assert.match(html, /Demo figures at a glance/);
  assert.ok(
    html.includes(formatINR(preview.netWorth ?? 0)),
    "expected the hero to show the shared net-worth derivation",
  );
  // Phase 6: the strip shows the current-value definition —
  // ₹2,89,194.50 net worth, ₹1,39,194.50 invested — never the old
  // ₹2,79,700 / ₹1,29,700 cost-basis figures.
  assert.equal(preview.netWorth, 289194.5);
  assert.equal(preview.invested, 139194.5);
  assert.ok(html.includes("₹2,89,194.50"));
  assert.ok(html.includes("₹1,39,194.50"));
  assert.ok(html.includes(formatINR(preview.invested)));
  assert.ok(html.includes(formatINR(preview.cash)));
  assert.ok(xirr !== null);
  assert.ok(html.includes(proofStats.formatPercent1(xirr.rate)));
  assert.match(html, /Sample demo figures/);
});

test("the landing page renders the proof strip from the fixtures", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  const summary = guest.guestPortfolioSummary();
  const asOf = proofStats.todayIso();
  const xirr = proofStats.portfolioXirr(summary.holdings, asOf);
  // IST month window: new Date() local parts are UTC on this VM
  // and slip a month behind the fixtures between 00:00-05:30 IST.
  const [istYear, istMonth] = proofStats.todayIso().split("-").map(Number);
  const savings = proofStats.monthSavings(
    guest.guestTransactions(),
    istYear,
    istMonth - 1,
  );
  const bills = proofStats.billsOnTime(guest.guestBills(), asOf);
  const nifty = proofStats.indexRangeReturn(
    guest.guestMarketHistory("^NSEI", "5y").bars,
    xirr?.firstBuyDate ?? asOf,
  );
  assert.match(html, /Your money, <em[^>]*>measured<\/em>/);
  assert.ok(xirr !== null && savings !== null && nifty !== null);
  assert.ok(html.includes(proofStats.formatPercent1(xirr.rate)));
  assert.ok(html.includes(proofStats.formatPercent1(savings.rate)));
  assert.ok(html.includes(`${bills.paidOnTime} of ${bills.due}`));
  assert.ok(
    html.includes(
      proofStats.formatSignedPercent1(
        summary.totals.totalGainLossPercent / 100,
      ),
    ),
  );
  assert.ok(
    html.includes(proofStats.formatSignedPercent1(nifty.returnPercent)),
  );
  assert.ok(html.includes(proofStats.formatDateLong(asOf)));
  assert.ok(html.includes(proofStats.formatMonthYear(istYear, istMonth - 1)));
  // Collapsible full report (details/summary), with the holdings,
  // bills and benchmark behind it.
  assert.match(html, /Read the full report/);
  for (const symbol of ["RELIANCE.NS", "TCS.NS", "INFY.NS", "HDFCBANK.NS"]) {
    assert.ok(html.includes(symbol), `expected the report to list ${symbol}`);
  }
  assert.ok(html.includes("Paid on time"));
  assert.ok(html.includes("Overdue, unpaid"));
  assert.ok(html.includes(formatINR(nifty.startClose)));
  assert.ok(html.includes(formatINR(nifty.endClose)));
  // The headline, preview, ticker sections and footer all survive.
  // Fix 10 — the headline rises word by word out of masks, so the
  // words are in separate spans: match the tag-stripped text.
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /Every rupee/);
  assert.match(text, /has a job/);
  assert.match(text, /in one place\./);
  assert.match(html, /Monthly cash flow/);
  // 13 Dec 2026: the Market today section was removed; the
  // disclaimer it shared a page with now lives in the footer.
  assert.doesNotMatch(html, /id="market-today"/);
  assert.match(html, /id="disclaimer"/);
  assert.match(html, /Start with what you <em[^>]*>know<\/em>\./);
  assert.match(html, /Open your dashboard/);
});
