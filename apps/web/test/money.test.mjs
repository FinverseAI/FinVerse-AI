import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const { formatINR, formatINRChange, Money } = await import("../lib/money.tsx");

test("formatINR uses Indian grouping with a rupee prefix", () => {
  assert.equal(formatINR(139195), "₹1,39,195");
  assert.equal(formatINR(289194.5), "₹2,89,194.50");
  assert.equal(formatINR(1542.3), "₹1,542.30");
});

test("formatINR compact mode uses lakh notation", () => {
  assert.equal(formatINR(139195, true), "₹1.39L");
});

test("formatINR renders negatives with a minus sign, never a hyphen", () => {
  assert.equal(formatINR(-950), "−₹950");
  assert.equal(formatINRChange(-950), "−₹950");
  assert.equal(formatINRChange(1240), "+₹1,240");
});

test("Money renders tabular figures", () => {
  const html = renderToString(createElement(Money, { value: 139195 }));
  assert.match(html, /₹1,39,195/);
  assert.match(html, /tabular-nums/);
});
