import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import {
  deriveDebtSummary,
  normalizePayoffProgress,
  parseDebtSummaryResponse,
  parseDebtsResponse,
  topDebts,
} from "../lib/debts.ts";
await register("./tsx-loader.mjs", import.meta.url);

const dash = "../app/(module-one)/dashboard";
const DebtCard = (await import(`${dash}/debt-card.tsx`)).default;
const { DebtCardView, DebtSnapshotCard } = await import(
  `${dash}/debt-card.tsx`
);

const noop = () => {};

function render(element) {
  // React inserts <!-- --> comment nodes around interpolated text in SSR
  // output; strip them so assertions read the text a user sees.
  return renderToString(element).replaceAll("<!-- -->", "");
}

const debts = [
  {
    id: "d1",
    name: "Home loan",
    lender: "HDFC Bank",
    totalAmount: 2000000,
    remainingAmount: 1200000,
    interestRateApr: 8.5,
    emiAmount: 25000,
    dueDay: 5,
    status: "active",
  },
  {
    id: "d2",
    name: "Car loan",
    lender: "SBI",
    totalAmount: 600000,
    remainingAmount: 180000,
    interestRateApr: 9.2,
    emiAmount: 12000,
    dueDay: 10,
    status: "active",
  },
  {
    id: "d3",
    name: "Personal loan",
    lender: "ICICI Bank",
    totalAmount: 300000,
    remainingAmount: 50000,
    interestRateApr: 12,
    emiAmount: 8000,
    dueDay: 15,
    status: "active",
  },
  {
    id: "d4",
    name: "Old education loan",
    lender: "PNB",
    totalAmount: 100000,
    remainingAmount: 0,
    interestRateApr: null,
    emiAmount: 0,
    dueDay: 1,
    status: "paid",
  },
];

const summary = {
  totalRemaining: 1430000,
  totalMonthlyEmi: 45000,
  payoffProgress: 52,
};

function renderView(overrides = {}) {
  return render(
    createElement(DebtCardView, {
      debts,
      summary,
      loading: false,
      error: "",
      onRetry: noop,
      variant: "full",
      ...overrides,
    }),
  );
}

test("DebtCardView (full) shows totals, progress, and the largest debts", () => {
  const html = renderView();
  assert.match(html, /Debts/);
  assert.match(html, /₹14,30,000/);
  assert.match(html, /₹45,000/);
  assert.match(html, /52% paid off/);
  assert.match(html, /Largest debts/);
  assert.match(html, /Home loan/);
  assert.match(html, /HDFC Bank/);
  assert.match(html, /EMI ₹25,000\/mo/);
  assert.match(html, /due day 5/);
  assert.match(html, /Car loan/);
  assert.match(html, /Personal loan/);
  // Largest first: home loan precedes the car loan, which precedes
  // the personal loan; the paid-off loan is not listed at all.
  assert.ok(html.indexOf("Home loan") < html.indexOf("Car loan"));
  assert.ok(html.indexOf("Car loan") < html.indexOf("Personal loan"));
  assert.doesNotMatch(html, /Old education loan/);
  assert.match(html, /href="\/debts"/);
});

test("debt cards carry no mutation affordances, only a link to /debts", () => {
  const html = renderView();
  assert.doesNotMatch(html, /Add debt|Record a payment|Pay now/);
  const compact = render(
    createElement(DebtCardView, {
      debts,
      summary,
      loading: false,
      error: "",
      onRetry: noop,
      variant: "compact",
    }),
  );
  assert.doesNotMatch(compact, /Add debt|Record a payment|Pay now/);
  assert.match(compact, /href="\/debts"/);
});

test("DebtCardView (compact) shows totals and progress but no debt list", () => {
  const html = render(
    createElement(DebtCardView, {
      debts,
      summary,
      loading: false,
      error: "",
      onRetry: noop,
      variant: "compact",
    }),
  );
  assert.match(html, /Debts at a glance/);
  assert.match(html, /₹14,30,000/);
  assert.match(html, /₹45,000/);
  assert.match(html, /52% paid off/);
  assert.doesNotMatch(html, /Largest debts|Home loan|Car loan/);
});

test("DebtCardView derives the summary from the list when none is given", () => {
  const html = renderView({ summary: null });
  assert.match(html, /₹14,30,000/);
  assert.match(html, /₹45,000/);
  // Active-only denominator, matching the backend summary:
  // (2,900,000 borrowed − 1,430,000 remaining) / 2,900,000 ≈ 51%.
  // The paid-off ₹1,00,000 loan is excluded from the denominator.
  assert.match(html, /51% paid off/);
});

test("DebtCardView shows the loading state", () => {
  const html = renderView({ debts: null, summary: null, loading: true });
  assert.match(html, /Loading your debts…/);
  assert.doesNotMatch(html, /Home loan/);
});

test("DebtCardView shows the error state with a retry", () => {
  const html = renderView({
    debts: null,
    summary: null,
    loading: false,
    error: "Unable to reach your account.",
  });
  assert.match(html, /Unable to reach your account\./);
  assert.match(html, /Try again/);
});

test("DebtCardView shows the inviting empty state with a link to /debts", () => {
  const html = renderView({ debts: [], summary: null });
  assert.match(html, /No debts to pay off/);
  assert.match(html, /Add a debt on the debts page/);
  assert.match(html, /Go to the debts page/);
  assert.match(html, /href="\/debts"/);
  assert.doesNotMatch(html, /₹0/);
});

test("DebtCard and DebtSnapshotCard render their loading state before the fetch settles", () => {
  assert.match(render(createElement(DebtCard)), /Loading your debts…/);
  assert.match(render(createElement(DebtCard)), /Debts/);
  const snapshot = render(createElement(DebtSnapshotCard));
  assert.match(snapshot, /Loading your debts…/);
  assert.match(snapshot, /Debts at a glance/);
});

test("parseDebtsResponse accepts { debts } and a bare array, and coerces decimal strings", () => {
  const wrapped = parseDebtsResponse({
    debts: [
      {
        id: "d1",
        name: "Home loan",
        lender: "HDFC Bank",
        totalAmount: "2000000.00",
        remainingAmount: "1200000",
        interestRateApr: "8.5",
        emiAmount: 25000,
        dueDay: 5,
        status: "active",
      },
    ],
  });
  assert.equal(wrapped?.length, 1);
  assert.equal(wrapped?.[0].totalAmount, 2000000);
  assert.equal(wrapped?.[0].remainingAmount, 1200000);
  assert.equal(wrapped?.[0].interestRateApr, 8.5);
  const bare = parseDebtsResponse(debts);
  assert.equal(bare?.length, 4);
  assert.equal(parseDebtsResponse({}), null);
  assert.equal(parseDebtsResponse({ debts: "no" }), null);
  assert.equal(parseDebtsResponse(null), null);
  assert.deepEqual(parseDebtsResponse({ debts: [{ name: "" }] }), []);
});

test("parseDebtSummaryResponse normalises payoff progress to a percent", () => {
  assert.deepEqual(
    parseDebtSummaryResponse({
      totalRemaining: "1430000",
      totalMonthlyEmi: 45000,
      payoffProgress: 0.52,
    }),
    { totalRemaining: 1430000, totalMonthlyEmi: 45000, payoffProgress: 52 },
  );
  assert.equal(
    parseDebtSummaryResponse({ payoffProgress: 62 })?.payoffProgress,
    62,
  );
  assert.equal(parseDebtSummaryResponse({}), null);
  assert.equal(parseDebtSummaryResponse("no"), null);
  assert.equal(normalizePayoffProgress(0.62), 62);
  assert.equal(normalizePayoffProgress(62), 62);
  assert.equal(normalizePayoffProgress(150), 100);
  assert.equal(normalizePayoffProgress(-5), 0);
});

test("deriveDebtSummary and topDebts count active debts only", () => {
  const derived = deriveDebtSummary(debts);
  assert.equal(derived.totalRemaining, 1430000);
  assert.equal(derived.totalMonthlyEmi, 45000);
  // Paid-off d4 (₹1,00,000 borrowed, ₹0 left) is excluded from the
  // denominator, matching the backend summary: 1 − 14,30,000/29,00,000.
  assert.ok(Math.abs(derived.payoffProgress - 50.69) < 0.01);
  const top = topDebts(debts, 2);
  assert.deepEqual(
    top.map((debt) => debt.name),
    ["Home loan", "Car loan"],
  );
  assert.deepEqual(deriveDebtSummary([]), {
    totalRemaining: 0,
    totalMonthlyEmi: 0,
    payoffProgress: 0,
  });
});
