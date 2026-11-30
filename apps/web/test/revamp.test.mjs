import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDigest,
  concentrationDeduction,
  freshnessLabel,
} from "../lib/market.ts";
import {
  annualisedVolatilityPercent,
  maxDrawdownPercent,
  periodReturnPercent,
} from "../lib/portfolio.ts";
import { explainMatch } from "../lib/rag.ts";
import { suggestedQuestions } from "../lib/ai.ts";
import { buildNotificationFeed } from "../lib/notifications.ts";

test("concentrationDeduction: full marks at 20% or less, zero at 100%", () => {
  assert.deepEqual(concentrationDeduction(20), { points: 15, deduction: 0 });
  assert.deepEqual(concentrationDeduction(10), { points: 15, deduction: 0 });
  assert.deepEqual(concentrationDeduction(100), { points: 0, deduction: 15 });
  const mid = concentrationDeduction(60);
  assert.equal(mid.points, 7.5);
  assert.equal(mid.deduction, 7.5);
});

test("freshnessLabel: just now, minutes, stale after 15 minutes", () => {
  const now = new Date("2026-11-30T12:00:00Z").getTime();
  assert.equal(freshnessLabel("2026-11-30T11:59:30Z", now), "Just now");
  assert.equal(freshnessLabel("2026-11-30T11:55:00Z", now), "5 min ago");
  assert.equal(
    freshnessLabel("2026-11-30T11:40:00Z", now),
    "Stale — 20 min old",
  );
  assert.equal(freshnessLabel(null, now), "Freshness unknown");
});

test("buildDigest: >2% move since last visit, fired alerts first", () => {
  const quotes = [
    { symbol: "RELIANCE.NS", price: 1030, changePercent: 1.2 },
    { symbol: "TCS.NS", price: 3000, changePercent: -0.5 },
    { symbol: "INFY.NS", price: 1500, changePercent: 0.1 },
  ];
  const lastSeen = {
    "RELIANCE.NS": { price: 1000 },
    "TCS.NS": { price: 3000 },
    "INFY.NS": { price: 1450 },
  };
  const fired = new Set(["TCS.NS"]);
  const digest = buildDigest(quotes, lastSeen, fired);
  assert.equal(digest.length, 3);
  const alert = digest.find((item) => item.symbol === "TCS.NS");
  assert.equal(alert.kind, "alert");
  assert.ok(digest.some((item) => item.symbol === "RELIANCE.NS"));
  assert.ok(digest.some((item) => item.symbol === "INFY.NS"));
});

test("buildDigest: no move under 2%, no alert, no entry", () => {
  const digest = buildDigest(
    [{ symbol: "TCS.NS", price: 3010, changePercent: 0.3 }],
    { "TCS.NS": { price: 3000 } },
    new Set(),
  );
  assert.deepEqual(digest, []);
});

test("explainMatch lists the passing filters with actual values", () => {
  const stock = {
    symbol: "RELIANCE.NS",
    name: "Reliance Industries",
    price: 2500,
    changePercent: 1,
    marketCap: 17_000_000_000_000,
    trailingPE: 20,
    sector: "Energy",
    rsi14: 55,
    sma20: 2400,
    sma50: 2300,
    change1moPercent: 6,
    stale: false,
    volume: 1_000_000,
    dividendYield: 0.01,
  };
  const reasons = explainMatch(stock, { maxPe: 25, minDividendYield: 0.5 });
  assert.ok(reasons.length >= 2);
  assert.ok(reasons.some((reason) => reason.includes("P/E")));
});

test("explainMatch never credits a filter the stock has no value for", () => {
  const stock = {
    symbol: "X.NS",
    name: null,
    price: null,
    changePercent: null,
    marketCap: null,
    trailingPE: null,
    sector: null,
    rsi14: null,
    sma20: null,
    sma50: null,
    change1moPercent: null,
    stale: false,
  };
  assert.deepEqual(explainMatch(stock, { maxPe: 25 }), []);
});

test("portfolio math: period return, drawdown, volatility", () => {
  assert.equal(periodReturnPercent([100, 110]), 10);
  assert.equal(periodReturnPercent([100]), null);
  assert.equal(maxDrawdownPercent([100, 120, 90, 110]), -25);
  assert.equal(maxDrawdownPercent([100, 110]), 0);
  const vol = annualisedVolatilityPercent([
    100, 101, 100, 102, 101, 103, 102, 104,
  ]);
  assert.ok(vol !== null && vol > 0 && vol < 100);
  assert.equal(annualisedVolatilityPercent([100]), null);
});

test("suggestedQuestions: stock-specific first, max 4", () => {
  const questions = suggestedQuestions({
    symbol: "RELIANCE.NS",
    symbolName: "Reliance Industries",
  });
  assert.ok(questions.length >= 2 && questions.length <= 4);
  assert.ok(questions[0].includes("RELIANCE.NS"));
  const generic = suggestedQuestions({});
  assert.ok(generic.length >= 1);
});

test("buildNotificationFeed: overdue bills first, then newest", () => {
  const feed = buildNotificationFeed(
    [
      { id: "b1", name: "Rent", amount: 10000, dueDate: "2026-11-29" },
      { id: "b2", name: "Electricity", amount: 1500, dueDate: "2026-12-05" },
      {
        id: "b3",
        name: "Paid",
        amount: 500,
        dueDate: "2026-11-29",
        paidTotal: 500,
      },
    ],
    [
      {
        id: "a1",
        symbol: "TCS.NS",
        name: "TCS",
        alertDirection: "above",
        alertPrice: 3000,
        currency: "INR",
        firedAt: "2026-11-30T06:00:00Z",
      },
    ],
    "2026-11-30",
  );
  assert.ok(feed.length >= 2);
  assert.equal(feed[0].source, "bill");
  assert.ok(
    !feed.some(
      (item) =>
        item.source === "bill" &&
        "billName" in item &&
        item.billName === "Paid",
    ),
  );
});
