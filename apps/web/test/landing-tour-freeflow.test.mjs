import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { fileURLToPath } from "node:url";

await register("./tsx-loader.mjs", import.meta.url);

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const guest = await import("../lib/guest.ts");
const { formatINR } = await import("../lib/money-format.ts");
const LandingPage = (await import("../app/(module-one)/landing-page.tsx"))
  .default;
// Fix 7 — the landing header carries the global AI chat FAB, which
// reads its open state from the provider the root layout renders.
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");
const tourSource = readFileSync(
  join(webRoot, "app/(module-one)/landing-tour.tsx"),
  "utf8",
);
const css = readFileSync(
  join(webRoot, "app/(module-one)/landing.module.css"),
  "utf8",
);

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

function landingHtml() {
  return render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
}

// The demo's own chips, applied independently in the test — the
// expected shortlist is re-derived from the fixtures here, never
// copied from the implementation.
const LARGE_CAP_MIN = 1_000_000_000_000; // ₹1 lakh crore

function expectedShortlist() {
  return guest
    .guestScreen()
    .matches.map((stock) => {
      const fundamentals = guest.guestMarketProfile(stock.symbol).fundamentals;
      const roe =
        fundamentals === null || fundamentals.returnOnEquity === null
          ? null
          : Math.round(fundamentals.returnOnEquity * 1000) / 10;
      return { ...stock, roe };
    })
    .filter(
      (stock) =>
        stock.trailingPE !== null &&
        stock.trailingPE < 25 &&
        stock.roe !== null &&
        stock.roe > 15 &&
        stock.marketCap !== null &&
        stock.marketCap >= LARGE_CAP_MIN,
    )
    .sort((a, b) => (b.marketCap ?? -1) - (a.marketCap ?? -1));
}

test("Fix 11 screener: shortlist is the chips applied to the demo fundamentals", () => {
  const { shortlist, screenedOut, screened, total, noFundamentals } =
    guest.guestTourScreener();
  const expected = expectedShortlist();
  assert.deepEqual(
    shortlist.map((row) => row.symbol),
    expected.map((stock) => stock.symbol),
  );
  assert.equal(screened, guest.guestScreen().matches.length);
  assert.equal(total, guest.guestMarketOverview().universe.length);
  assert.equal(noFundamentals, total - screened);
  for (const [index, row] of shortlist.entries()) {
    const stock = expected[index];
    assert.ok(stock, `expected a screened stock at ${index}`);
    assert.equal(row.price, stock.price);
    assert.equal(row.trailingPE, stock.trailingPE);
    assert.equal(row.roePercent, stock.roe);
    assert.equal(row.sector, stock.sector);
    assert.ok(stock.marketCap !== null);
    const lakhCrore = Math.round((stock.marketCap / 1e12) * 100) / 100;
    assert.equal(row.marketCapLabel, `₹${lakhCrore} lakh crore`);
    assert.ok(row.trailingPE < 25, `${row.symbol} P/E must be < 25`);
    assert.ok(row.roePercent > 15, `${row.symbol} ROE must be > 15%`);
  }
  // Every screened stock that fails is named with its failing check.
  assert.deepEqual(
    screenedOut.map((row) => row.symbol).sort(),
    guest
      .guestScreen()
      .matches.map((stock) => stock.symbol)
      .filter((symbol) => !shortlist.some((row) => row.symbol === symbol))
      .sort(),
  );
  for (const row of screenedOut) {
    assert.match(
      row.reason,
      /P\/E \d+(\.\d+)? — above 25|ROE [\d.]+% — below 15%/,
    );
  }
  // The old rows were wrong and must not come back: RELIANCE
  // (P/E 28.4, ROE 9.6%) and TCS (P/E 26.1) fail the chips.
  assert.ok(!shortlist.some((row) => row.symbol === "RELIANCE.NS"));
  assert.ok(!shortlist.some((row) => row.symbol === "TCS.NS"));
  assert.ok(!tourSource.includes("3 of 17 match"));
  assert.ok(!tourSource.includes('"RELIANCE.NS"'));
});

test("Fix 11 screener: demo renders the shortlist rows and the screened-out strip", () => {
  assert.match(tourSource, /shortlist\.map\(/);
  assert.match(tourSource, /P\/E \{row\.trailingPE\}/);
  assert.match(tourSource, /ROE \{row\.roePercent\}%/);
  assert.match(tourSource, /row\.marketCapLabel\.toUpperCase\(\)/);
  assert.match(tourSource, /Why the rest missed the cut/);
  assert.match(tourSource, /screenedOut\.map/);
  assert.match(tourSource, /carry no fundamentals in/);
  const html = landingHtml();
  assert.match(html, /17 stocks in the sample universe · 7 carry fundamentals/);
  assert.match(html, /Large cap/);
});

test("Fix 11 bills: all six demo bills render with real amounts and due tags", () => {
  const html = landingHtml();
  for (const bill of guest.guestBills()) {
    assert.ok(html.includes(bill.name), `expected bill ${bill.name}`);
    assert.ok(
      html.includes(formatINR(bill.amount)),
      `expected ${formatINR(bill.amount)} for ${bill.name}`,
    );
  }
  // The full set, not just the three the old demo showed.
  assert.match(html, /Credit card – HDFC/);
  assert.match(html, /Gym membership/);
  assert.match(html, /Netflix/);
  assert.match(html, /DUE \/ 2 DAYS OVERDUE/);
  assert.match(html, /DUE \/ TOMORROW/);
  assert.match(html, /PAID/);
  assert.match(tourSource, /bills\.map/);
  assert.match(tourSource, /DEMO_PAY_BILL/);
});

test("Fix 11 goals + portfolio: mini bars, totals and gains come from the fixtures", () => {
  const html = landingHtml();
  const goals = guest.guestProfileResponse().goals;
  const savedTotal = goals.reduce(
    (sum, goal) => sum + Number(goal.saved_amount),
    0,
  );
  const targetTotal = goals.reduce(
    (sum, goal) => sum + Number(goal.target_amount),
    0,
  );
  assert.ok(html.includes(formatINR(savedTotal)));
  assert.ok(html.includes(formatINR(targetTotal)));
  assert.match(html, /saved across 3 goals/);
  assert.match(tourSource, /demoBarFull/);
  assert.match(tourSource, /GOAL \/ \{otherPct\}% FUNDED/);
  // Follow-up fix (1 Dec 2026): the gauge label is the true derived
  // value, not the loop's animated fill — SSR (phase 0) must read
  // 50% funded for the ₹1,50,000 / ₹3,00,000 goal, never 0%.
  const first = goals[0];
  const firstPct = Math.round(
    (Number(first.saved_amount) / Number(first.target_amount)) * 100,
  );
  assert.ok(html.includes(`${firstPct}% funded`));
  // "· 0% funded" is the gauge label's exact text — "50% funded"
  // contains the substring "0% funded", so the bare form can't be
  // asserted against.
  assert.ok(!html.includes("· 0% funded"));
  const summary = guest.guestPortfolioSummary();
  assert.ok(html.includes(formatINR(summary.totals.totalValue)));
  assert.ok(html.includes(formatINR(Math.abs(summary.totals.totalGainLoss))));
  assert.match(html, /Largest: HDFCBANK/);
  assert.match(html, /28\.5%/);
  assert.match(html, /Cash shown separately, never mixed in/);
  assert.match(tourSource, /demoGain/);
  assert.match(tourSource, /demoLoss/);
  assert.match(tourSource, /largestWeight/);
});

test("Fix 11 add + AI: recent transactions and grocery breakdown are wired in", async () => {
  assert.match(tourSource, /Also recorded this month/);
  assert.match(tourSource, /recent\.map/);
  assert.match(tourSource, /Where it went — \{grocery\.monthLabel\}/);
  assert.match(tourSource, /groceryBreakdown\.map/);
  assert.match(tourSource, /grocery transactions in/);
  // The AI demo's SSR answer (initial phase 1) uses the real
  // current-month grocery figures, and the breakdown behind it sums
  // to the same spent total.
  const { todayIso } = await import("../lib/proof-stats.ts");
  const currentKey = todayIso().slice(0, 7);
  const currentGrocery = guest
    .guestTransactions()
    .filter(
      (tx) => tx.category === "Groceries" && tx.date.slice(0, 7) === currentKey,
    );
  const spent = currentGrocery.reduce((sum, tx) => sum + -tx.amount, 0);
  const budget =
    (Number(guest.guestProfileResponse().profile.budget_split?.groceries ?? 0) /
      100) *
    Number(guest.guestProfileResponse().profile.monthly_income ?? 0);
  assert.ok(currentGrocery.length > 0);
  const html = landingHtml();
  assert.match(html, /Did I go over my grocery budget\?/);
  assert.ok(html.includes(formatINR(spent)));
  assert.ok(html.includes(formatINR(budget)));
  assert.ok(html.includes(formatINR(budget - spent)));
});

test("Fix 11 free-flowing composition: doodle layer, stagger, flow-in, even-slide drop", () => {
  assert.match(tourSource, /DoodlePattern tone="canvas"/);
  assert.match(tourSource, /import DoodlePattern from "\.\/landing-doodle"/);
  const html = landingHtml();
  assert.ok(
    (html.match(/data-testid="doodle-pattern"/g) ?? []).length >= 6,
    "one doodle layer per demo frame",
  );
  assert.match(
    css,
    /\.demoList li:nth-child\(even\) \{\s*margin-left: 0\.75rem;/,
  );
  assert.match(
    css,
    /\.tourSlide:nth-child\(even\) \.tourDemo \{\s*margin-top: clamp\(0rem, 4vh, 2\.5rem\);/,
  );
  assert.match(css, /\.demoFlow \{\s*animation: demo-flow-in 500ms/);
  assert.match(css, /@keyframes demo-flow-in \{/);
  assert.match(tourSource, /flowStyle\(/);
});

test("Follow-up fix (1 Dec 2026): tour rows hug their content — no full-viewport empty bands", () => {
  // Rows used to be 100% of the deck with min-height: 100% slides,
  // so every slide carried empty cream above and below its content.
  assert.match(css, /\.tourDeck \{[^}]*grid-auto-rows: auto;/s);
  const slideAt = css.indexOf(".tourSlide {");
  const slideBlock = css.slice(slideAt, css.indexOf("}", slideAt));
  assert.ok(
    !slideBlock.includes("min-height: 100%"),
    "slides must not force full-deck height",
  );
  assert.match(
    css,
    /\.tour \{[^}]*padding-block: clamp\(3\.5rem, 6vw, 5rem\);/s,
  );
});

test("Fix 11 reduced motion: demos render their static final state", () => {
  assert.match(tourSource, /useReducedMotion/);
  assert.match(
    tourSource,
    /if \(reduced\) return \[steps\[steps\.length - 1\]!, NOOP_REPLAY\];/,
  );
  assert.match(tourSource, /if \(!active \|\| reduced\) return;/);
  const reducedCss = css.slice(
    css.indexOf("@media (prefers-reduced-motion: reduce)"),
  );
  assert.match(reducedCss, /\.demoFlow \{\s*animation: none;/);
  assert.match(reducedCss, /\.demoCaret \{\s*animation: none;/);
});
