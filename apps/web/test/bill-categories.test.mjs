import assert from "node:assert/strict";
import test from "node:test";
import {
  BILL_CATEGORIES,
  billCategoryLabel,
  groupBillsByCategory,
  UNCATEGORISED_LABEL,
} from "../lib/bill-categories.ts";

test("bill categories are the transaction expense categories, without Income", () => {
  assert.equal(BILL_CATEGORIES.includes("Income"), false);
  assert.equal(BILL_CATEGORIES.includes("Rent"), true);
  assert.equal(BILL_CATEGORIES.includes("Bills & Utilities"), true);
  assert.equal(BILL_CATEGORIES.length, 12);
});

test("a missing or blank bill category shows as Uncategorised", () => {
  assert.equal(billCategoryLabel(null), UNCATEGORISED_LABEL);
  assert.equal(billCategoryLabel(undefined), UNCATEGORISED_LABEL);
  assert.equal(billCategoryLabel("  "), UNCATEGORISED_LABEL);
  assert.equal(billCategoryLabel("Rent"), "Rent");
});

test("groupBillsByCategory totals each category with counts, largest first", () => {
  const totals = groupBillsByCategory([
    { category: "Rent", amount: 18000, paidTotal: 0 },
    { category: "Bills & Utilities", amount: 1850, paidTotal: 1850 },
    { category: "Bills & Utilities", amount: 999, paidTotal: 0 },
    { category: null, amount: 500, paidTotal: 0 },
  ]);
  assert.deepEqual(totals, [
    { category: "Rent", count: 1, total: 18000, paidTotal: 0 },
    {
      category: "Bills & Utilities",
      count: 2,
      total: 2849,
      paidTotal: 1850,
    },
    { category: "Uncategorised", count: 1, total: 500, paidTotal: 0 },
  ]);
});

test("groupBillsByCategory is empty for no bills", () => {
  assert.deepEqual(groupBillsByCategory([]), []);
});
