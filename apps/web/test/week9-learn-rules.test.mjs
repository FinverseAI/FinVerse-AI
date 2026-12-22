// Week 9 (22 Dec 2026): learning categorisation rules from corrections.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { ruleToOffer } = await import("../lib/category-rules.ts");

const rule = (merchant, category) => ({
  id: "r1",
  merchant,
  category,
  createdAt: "2026-12-22T00:00:00.000Z",
});

test("a category change offers a rule for that merchant", () => {
  assert.deepEqual(ruleToOffer([], " Swiggy ", "Others", "Food & Dining"), {
    merchant: "Swiggy",
    category: "Food & Dining",
  });
});

test("no offer when the category did not change or the name is empty", () => {
  assert.equal(
    ruleToOffer([], "Swiggy", "Food & Dining", "Food & Dining"),
    null,
  );
  assert.equal(ruleToOffer([], "  ", "Others", "Food & Dining"), null);
});

test("no offer when a rule already covers the merchant", () => {
  assert.equal(
    ruleToOffer(
      [rule("swiggy", "Food & Dining")],
      "Swiggy Instamart",
      "Food & Dining",
      "Groceries",
    ),
    null,
  );
});

test("the transactions view offers the rule after a save, never silently", () => {
  const view = read("app/transactions/transactions-view.tsx");
  assert.match(
    view,
    /offerRuleAfterCorrection\(\s*input\.name,\s*before\.category,\s*input\.category/,
  );
  assert.match(view, /undoLabel: "Make it a rule"/);
  assert.match(view, /durationMs: 12000/);
});

test("toasts take an optional duration, defaulting to 5 seconds", () => {
  assert.match(read("lib/toast.tsx"), /input\.durationMs \?\? 5000/);
});
