import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const {
  alertReviewFacts,
  billReviewFacts,
  contributionReviewFacts,
  goalReviewFacts,
  holdingReviewFacts,
  paymentReviewFacts,
  ReviewReceipt,
  ReviewStep,
  transactionReviewFacts,
} = await import("../app/(module-one)/dashboard/review-step.tsx");
const { money } = await import("../app/(module-one)/dashboard/data.ts");
const { formatPrice } = await import("../lib/market.ts");
const { activityError, ActivityApiError } =
  await import("../app/(module-one)/dashboard/use-activity.ts");

const READ_ONLY_MESSAGE =
  "Guest demo is read-only. Create an account or sign in to make changes.";

function factValues(facts) {
  return Object.fromEntries(facts.map((fact) => [fact.label, fact.value]));
}

/**
 * Rendered HTML as plain text: renderToString inserts comment nodes
 * between JSX text and expressions, and escapes ampersands — strip
 * both so assertions read the copy the user sees.
 */
function text(html) {
  return html
    .replaceAll("<!-- -->", "")
    .replaceAll("&amp;", "&")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"');
}

test("transaction review lists every fact from the form input", () => {
  const facts = factValues(
    transactionReviewFacts({
      name: "Swiggy dinner",
      category: "Food & Dining",
      amount: -850,
      date: "2026-11-28",
    }),
  );
  assert.equal(facts["Description"], "Swiggy dinner");
  assert.equal(facts["Type"], "Expense");
  assert.equal(facts["Amount"], money(-850));
  assert.equal(facts["Category"], "Food & Dining");
  assert.equal(facts["Date"], "28 Nov 2026");
  const income = factValues(
    transactionReviewFacts({
      name: "Monthly salary",
      category: "Income",
      amount: 90000,
      date: "2026-11-01",
    }),
  );
  assert.equal(income["Type"], "Income");
  assert.equal(income["Amount"], money(90000));
});

test("bill review lists every fact from the form input", () => {
  const facts = factValues(
    billReviewFacts({
      name: "Electricity",
      amount: 2400,
      dueDate: "2026-12-05",
      autoPay: true,
      recurrence: "monthly",
    }),
  );
  assert.equal(facts["Bill name"], "Electricity");
  assert.equal(facts["Amount"], money(2400));
  assert.equal(facts["Due date"], "5 Dec 2026");
  assert.equal(facts["Repeats"], "Monthly");
  assert.equal(facts["Auto-pay"], "Yes");
  const oneOff = factValues(
    billReviewFacts({
      name: "Plumber",
      amount: 1500,
      dueDate: "2026-12-05",
      autoPay: false,
      recurrence: null,
    }),
  );
  assert.equal(oneOff["Repeats"], "One-off");
  assert.equal(oneOff["Auto-pay"], "No");
});

test("payment review lists the bill, the payment, and what remains", () => {
  const facts = factValues(
    paymentReviewFacts(
      { name: "Electricity", amount: 2400, paidTotal: 400 },
      { amount: 1000, paidDate: "2026-11-30" },
    ),
  );
  assert.equal(facts["Bill"], "Electricity");
  assert.equal(facts["Amount paid"], money(1000));
  assert.equal(facts["Date paid"], "30 Nov 2026");
  assert.equal(facts["Bill total"], money(2400));
  assert.equal(facts["Remaining after payment"], money(1000));
});

test("savings review lists the goal, the amount, and the new saved total", () => {
  const goal = {
    name: "Emergency fund",
    target_amount: "300000.00",
    target_date: "2027-06-30",
    priority: "high",
    saved_amount: "150000.00",
  };
  const facts = factValues(
    contributionReviewFacts(goal, {
      amount: 5000,
      date: "2026-11-30",
      note: "Salary day",
    }),
  );
  assert.equal(facts["Goal"], "Emergency fund");
  assert.equal(facts["Amount"], money(5000));
  assert.equal(facts["Date"], "30 Nov 2026");
  assert.equal(facts["Note"], "Salary day");
  assert.equal(facts["Saved after this"], money(155000));
  assert.equal(facts["Target"], money(300000));
  const noNote = factValues(
    contributionReviewFacts(goal, { amount: 5000, date: "2026-11-30" }),
  );
  assert.equal(noNote["Note"], "No note");
});

test("goal review lists every fact from the goal form", () => {
  const facts = factValues(
    goalReviewFacts({
      name: "New laptop",
      target_amount: "120000.00",
      target_date: "2027-03-31",
      priority: "medium",
      saved_amount: "20000.00",
    }),
  );
  assert.equal(facts["Goal name"], "New laptop");
  assert.equal(facts["Target amount"], money(120000));
  assert.equal(facts["Target date"], "31 Mar 2027");
  assert.equal(facts["Priority"], "medium");
  assert.equal(facts["Already saved"], money(20000));
});

test("holding review lists every fact, including the computed total cost", () => {
  const facts = factValues(
    holdingReviewFacts({
      symbol: "RELIANCE.NS",
      quantity: 10,
      buyPrice: 2400,
      buyDate: "2025-01-15",
      currency: "INR",
      name: "Reliance Industries",
      sector: "Energy",
    }),
  );
  assert.equal(facts["Symbol"], "RELIANCE.NS");
  assert.equal(facts["Quantity"], "10");
  assert.equal(facts["Average purchase cost"], formatPrice(2400, "INR"));
  assert.equal(facts["Total cost"], formatPrice(24000, "INR"));
  assert.equal(facts["Buy date"], "15 Jan 2025");
  assert.equal(facts["Currency"], "INR");
  assert.equal(facts["Company name"], "Reliance Industries");
  assert.equal(facts["Sector"], "Energy");
  const minimal = factValues(
    holdingReviewFacts({
      symbol: "TCS.NS",
      quantity: 2,
      buyPrice: 3000,
      buyDate: "2025-02-01",
      currency: "INR",
    }),
  );
  assert.equal(minimal["Company name"], undefined);
  assert.equal(minimal["Sector"], undefined);
});

test("alert review lists the stock, direction, target, and current price", () => {
  const facts = factValues(
    alertReviewFacts({
      symbol: "TCS.NS",
      name: "Tata Consultancy Services",
      direction: "above",
      price: "3150",
      currency: "INR",
      currentPrice: 3148.55,
    }),
  );
  assert.equal(facts["Stock"], "Tata Consultancy Services (TCS.NS)");
  assert.equal(facts["Alert"], "At or above");
  assert.equal(facts["Target price"], formatPrice(3150, "INR"));
  assert.equal(facts["Current price"], formatPrice(3148.55, "INR"));
  const below = factValues(
    alertReviewFacts({
      symbol: "SBIN.NS",
      direction: "below",
      price: "800",
    }),
  );
  assert.equal(below["Stock"], "SBIN.NS");
  assert.equal(below["Alert"], "At or below");
  assert.equal(below["Target price"], "800");
  assert.equal(below["Current price"], undefined);
});

test("review step renders every fact with a Change link and does not save on render", () => {
  let confirmed = false;
  const facts = transactionReviewFacts({
    name: "Swiggy dinner",
    category: "Food & Dining",
    amount: -850,
    date: "2026-11-28",
  }).map((fact) => ({ ...fact, onChange: () => {} }));
  const html = text(
    renderToString(
      createElement(ReviewStep, {
        title: "Review this transaction",
        intro: "Check every detail before saving.",
        facts,
        confirmLabel: "Add transaction",
        onConfirm: () => {
          confirmed = true;
        },
        onBack: () => {},
      }),
    ),
  );
  for (const fact of facts) {
    assert.ok(html.includes(fact.value), `missing fact value ${fact.value}`);
    assert.ok(
      html.includes(`Change ${fact.label}`),
      `missing Change link for ${fact.label}`,
    );
  }
  assert.ok(html.includes("Review this transaction"));
  assert.ok(html.includes("Add transaction"));
  assert.ok(html.includes("Back to edit"));
  assert.equal(confirmed, false);
});

test("review step renders every flow's facts", () => {
  const cases = [
    billReviewFacts({
      name: "Electricity",
      amount: 2400,
      dueDate: "2026-12-05",
      autoPay: true,
      recurrence: "monthly",
    }),
    paymentReviewFacts(
      { name: "Electricity", amount: 2400, paidTotal: 400 },
      { amount: 1000, paidDate: "2026-11-30" },
    ),
    contributionReviewFacts(
      {
        name: "Emergency fund",
        target_amount: "300000.00",
        target_date: "2027-06-30",
        priority: "high",
        saved_amount: "150000.00",
      },
      { amount: 5000, date: "2026-11-30", note: "Salary day" },
    ),
    goalReviewFacts({
      name: "New laptop",
      target_amount: "120000.00",
      target_date: "2027-03-31",
      priority: "medium",
      saved_amount: "20000.00",
    }),
    holdingReviewFacts({
      symbol: "RELIANCE.NS",
      quantity: 10,
      buyPrice: 2400,
      buyDate: "2025-01-15",
      currency: "INR",
      name: "Reliance Industries",
      sector: "Energy",
    }),
    alertReviewFacts({
      symbol: "TCS.NS",
      name: "Tata Consultancy Services",
      direction: "above",
      price: "3150",
      currency: "INR",
      currentPrice: 3148.55,
    }),
  ];
  for (const facts of cases) {
    const html = text(
      renderToString(
        createElement(ReviewStep, {
          title: "Review",
          facts: facts.map((fact) => ({ ...fact, onChange: () => {} })),
          confirmLabel: "Confirm",
          onConfirm: () => {},
          onBack: () => {},
        }),
      ),
    );
    for (const fact of facts) {
      assert.ok(html.includes(fact.value), `missing fact value ${fact.value}`);
    }
  }
});

test("receipt shows Recorded and the saved record's reference", () => {
  const html = text(
    renderToString(
      createElement(ReviewReceipt, {
        reference: "bill-123",
        summary: "Electricity (₹2,400) added.",
        onDone: () => {},
      }),
    ),
  );
  assert.ok(html.includes("✓ Recorded"));
  assert.ok(html.includes("Reference: bill-123"));
  assert.ok(html.includes("Electricity"));
  assert.ok(html.includes("Done"));
});

test("guest 403 message survives the client error path and renders on the review step", () => {
  // The server refuses a guest mutation with 403; activityRequest
  // throws it as an ActivityApiError carrying the server message, and
  // activityError must pass that message through instead of replacing
  // it with a generic failure.
  assert.equal(
    activityError(new ActivityApiError(READ_ONLY_MESSAGE, 403)),
    READ_ONLY_MESSAGE,
  );
  const html = text(
    renderToString(
      createElement(ReviewStep, {
        title: "Review this bill",
        facts: billReviewFacts({
          name: "Electricity",
          amount: 2400,
          dueDate: "2026-12-05",
          autoPay: true,
          recurrence: "monthly",
        }).map((fact) => ({ ...fact, onChange: () => {} })),
        confirmLabel: "Add bill",
        onConfirm: () => {},
        onBack: () => {},
        error: READ_ONLY_MESSAGE,
      }),
    ),
  );
  assert.ok(html.includes(READ_ONLY_MESSAGE));
});
