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
const AuthForm = (await import("../auth/auth-form.tsx")).default;
const OnboardingForm = (
  await import("../app/(module-one)/onboarding/onboarding-form.tsx")
).default;

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

const preview = {
  netWorth: 289194.5,
  cash: 150000,
  invested: 139194.5,
  holdingsCount: 4,
};

test("Phase 2 hero: Decocode headline, mono eyebrow, fixture stats strip", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  assert.match(html, /FINVERSE \/ PERSONAL FINANCE \+ STOCKS/);
  // Fix 10 — the headline rises word by word out of masks, so the
  // words are in separate spans: match the tag-stripped text.
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /Every rupee/);
  assert.match(text, /has a job/);
  assert.match(text, /in one place\./);
  // Bottom strip: NET WORTH / INVESTED / CASH / XIRR from the fixtures.
  assert.ok(html.includes(formatINR(preview.netWorth)));
  assert.ok(html.includes(formatINR(preview.invested)));
  assert.ok(html.includes(formatINR(preview.cash)));
  const summary = guest.guestPortfolioSummary();
  const xirr = proofStats.portfolioXirr(
    summary.holdings,
    proofStats.todayIso(),
  );
  assert.ok(xirr !== null);
  assert.ok(html.includes(proofStats.formatPercent1(xirr.rate)));
  // The pinned morph's three stages are all present in the markup.
  assert.match(html, /A stack of rupee coins/);
  assert.match(html, /Portfolio allocation donut/);
  assert.match(html, /Goal trophy/);
});

test("Phase 2 tour deck: six slides, each with a looping demo + Replay", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  for (const label of [
    "Add transaction",
    "Bills",
    "Goals",
    "Portfolio",
    "Screener",
    "AI chat",
  ]) {
    assert.ok(html.includes(label), `expected a tour slide for ${label}`);
  }
  assert.match(html, /One product, six <em[^>]*>jobs<\/em>\./);
  assert.match(html, /↺ Replay/);
  // AI demo uses the real current-month grocery figures.
  assert.match(html, /Did I go over my grocery budget\?/);
  // Goal demo uses the real Emergency fund pair.
  assert.match(html, /Emergency fund/);
  assert.ok(html.includes(formatINR(150000)));
  assert.ok(html.includes(formatINR(300000)));
});

test("Phase 2 product panels, manifesto and final screen", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  assert.match(html, /GOALS \/ YOUR OWN VAULT/);
  assert.match(html, /SECURITY \/ LOCKED BY DESIGN/);
  assert.match(html, /SPENDING \/ EVERY RUPEE OUT HAS A REASON/);
  // The manifesto renders word-by-word in spans, so match on the
  // tag-stripped text.
  const text = html.replace(/<[^>]+>/g, "");
  assert.match(text, /Money is not a number on a screen/);
  assert.match(html, /Start with what you <em[^>]*>know<\/em>\./);
  assert.match(html, /Open your dashboard/);
  assert.match(html, /Mutual fund investments are subject to market risks/);
  assert.match(html, /Data: Yahoo Finance · NSE · BSE · SEBI, 15-min delayed/);
});

test("Phase 2 proof strip values are unchanged by the restyle", () => {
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
  assert.ok(xirr !== null && savings !== null);
  // XIRR drifts as the as-of date moves (8.2% on 1 Dec 2026, 8.1% on
  // 3 Dec): pin the literal to the hand-checked as-of date, and check
  // the rendered page against the value computed for today instead.
  const xirrPinned = proofStats.portfolioXirr(summary.holdings, "2026-12-01");
  assert.equal(proofStats.formatPercent1(xirrPinned.rate), "8.2%");
  assert.equal(proofStats.formatPercent1(savings.rate), "31.0%");
  assert.equal(`${bills.paidOnTime} of ${bills.due}`, "2 of 3");
  assert.equal(
    proofStats.formatSignedPercent1(summary.totals.totalGainLossPercent / 100),
    "+7.3%",
  );
  assert.ok(html.includes(proofStats.formatPercent1(xirr.rate)));
  assert.ok(html.includes("31.0%"));
  assert.ok(html.includes("2 of 3"));
  assert.ok(html.includes("+7.3%"));
  assert.match(html, /Read the full report/);
});

test("Phase 2 guest persona: landing preview agrees with the dashboard fixtures", () => {
  const html = render(
    createElement(AiChatProvider, null, createElement(LandingPage)),
  );
  // IST month window: new Date() local parts are UTC on this VM
  // and slip a month behind the fixtures between 00:00-05:30 IST.
  const [istYear, istMonth] = proofStats.todayIso().split("-").map(Number);
  const savings = proofStats.monthSavings(
    guest.guestTransactions(),
    istYear,
    istMonth - 1,
  );
  assert.ok(savings !== null);
  // Current-month income ₹90,000 and expenses ₹62,143 — the same
  // figures the dashboard renders from the same fixtures.
  assert.equal(savings.income, 90000);
  assert.equal(savings.expenses, 62143);
  assert.ok(html.includes(formatINR(90000)));
  assert.ok(html.includes(formatINR(62143)));
  assert.ok(html.includes(formatINR(27857)));
  // Grocery: real current-month total ₹8,440 against the real
  // ₹12,750 budget (15% of ₹85,000) — the old invented 7,450/6,500
  // pair is gone.
  assert.ok(html.includes(formatINR(8440)));
  assert.ok(html.includes(formatINR(12750)));
  assert.doesNotMatch(html, /₹7,450/);
  // Holdings: the same four symbols and values as the portfolio.
  const summary = guest.guestPortfolioSummary();
  for (const holding of summary.holdings) {
    assert.ok(html.includes(holding.symbol));
    assert.ok(
      html.includes(formatINR(holding.currentValue ?? holding.investedValue)),
    );
  }
});

test("Phase 2 auth: serif titles, Google + guest demo, one persona", () => {
  for (const mode of ["login", "sign-up"]) {
    const html = render(
      createElement(AuthForm, {
        mode,
        googleAuthEnabled: true,
        guestLoginEnabled: true,
        preview,
      }),
    );
    assert.match(html, /Continue with Google/);
    assert.match(html, /Continue as guest/);
    assert.match(html, /explore with sample data/);
    assert.match(html, /Demo only — nothing is saved/);
    assert.match(html, /₹2,89,194\.50/);
    assert.match(html, /Net worth tracked/);
    assert.match(html, /4 holdings/);
  }
  const login = render(
    createElement(AuthForm, {
      mode: "login",
      googleAuthEnabled: true,
      preview,
    }),
  );
  assert.match(login, /Welcome back/);
  const signup = render(
    createElement(AuthForm, {
      mode: "sign-up",
      googleAuthEnabled: true,
      preview,
    }),
  );
  assert.match(signup, /Create your account/);
});

test("Phase 2 onboarding: 3 steps, rail, Skip, Planning link", () => {
  const html = render(
    createElement(OnboardingForm, { initialName: "Test User" }),
  );
  assert.match(html, /Your money/);
  assert.match(html, /Your month/);
  assert.match(html, /Your first goal/);
  assert.match(html, /Step 1 of 3/);
  assert.match(html, /Skip this step/);
  assert.match(html, /Continue/);
  assert.match(html, /Finish setup/);
  assert.match(html, /href="\/planning"/);
  assert.doesNotMatch(html, /Step 1 of 4/);
  assert.doesNotMatch(html, /What should we call you\?/);
});
