import assert from "node:assert/strict";
import test from "node:test";
import { searchUserData, toUserSearchData } from "../lib/palette-search.ts";

const data = {
  transactions: [
    {
      id: "tx-1",
      name: "Weekly groceries",
      category: "Groceries",
      amount: -2450,
      date: "2026-12-01",
    },
    {
      id: "tx-2",
      name: "Salary",
      category: "Income",
      amount: 85000,
      date: "2026-12-01",
    },
  ],
  bills: [{ id: "bill-1", name: "Rent", amount: 18500, dueDate: "2026-12-05" }],
  goals: [
    { id: "goal-1", name: "Emergency fund", target_amount: "180000" },
    { name: "No-id goal", target_amount: "1000" },
  ],
  watchlist: [
    { id: "w-1", symbol: "RELIANCE.NS", name: "Reliance Industries" },
  ],
};

test("searchUserData matches transactions by name or category", () => {
  const [item] = searchUserData(data, "groc");
  assert.equal(item.kind, "transaction");
  assert.equal(item.label, "Weekly groceries");
  assert.equal(item.href, "/dashboard?dialog=edit-transaction&id=tx-1");
  assert.equal(searchUserData(data, "income").length, 1);
  assert.equal(searchUserData(data, "zzz").length, 0);
});

test("searchUserData maps bills to the bill edit form and goals to their detail page", () => {
  const [bill] = searchUserData(data, "rent");
  assert.equal(bill.kind, "bill");
  assert.equal(bill.href, "/dashboard?dialog=bill-edit&id=bill-1");
  const [goal] = searchUserData(data, "emergency");
  assert.equal(goal.kind, "goal");
  assert.equal(goal.href, "/goals/goal-1");
  // A goal without an id has no detail page, so it is never offered.
  assert.equal(searchUserData(data, "no-id").length, 0);
});

test("searchUserData maps watched stocks to the alert editor", () => {
  const [item] = searchUserData(data, "reliance");
  assert.equal(item.kind, "watchlist");
  assert.equal(item.href, "/market/watchlist?alert=RELIANCE.NS");
  assert.equal(searchUserData(data, "RELIANCE.NS").length, 1);
});

test("an empty query matches nothing", () => {
  assert.deepEqual(searchUserData(data, ""), []);
  assert.deepEqual(searchUserData(data, "  "), []);
});

test("toUserSearchData shapes unknown payloads defensively", () => {
  assert.deepEqual(toUserSearchData(null, undefined, "nope", 42), {
    transactions: [],
    bills: [],
    goals: [],
    watchlist: [],
  });
  const shaped = toUserSearchData(
    [
      {
        id: "tx-1",
        name: "Tea",
        category: "Food",
        amount: -50,
        date: "2026-12-01",
      },
      null,
    ],
    [{ id: "b-1", name: "Wifi", amount: 999, dueDate: "2026-12-03" }],
    [{ id: "g-1", name: "Trip", target_amount: "50000" }],
    [{ id: "w-1", symbol: "TCS.NS", name: "TCS" }],
  );
  assert.equal(shaped.transactions.length, 1);
  assert.equal(shaped.bills[0].dueDate, "2026-12-03");
  assert.equal(shaped.goals[0].id, "g-1");
  assert.equal(shaped.watchlist[0].symbol, "TCS.NS");
});
