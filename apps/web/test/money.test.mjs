import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");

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

test("Money honours the Settings money-format preference (5 Dec 2026)", () => {
  // The Settings "Money format" toggle persisted the preference but
  // nothing consumed it — every figure stayed full. Money now reads
  // it through the non-throwing hook; an explicit `compact` prop
  // still wins over the preference, and without a provider (SSR,
  // tests) figures stay full rather than blanking. Source-level
  // agreement (repo style): the provider's mount sync reads
  // localStorage in an effect, so a render test cannot flip the
  // preference — the wiring is pinned here instead.
  const money = readFileSync(join(webRoot, "lib/money.tsx"), "utf8");
  assert.match(money, /usePreferencesOptional/);
  assert.match(
    money,
    /const compact = compactProp \?\? prefs\?\.moneyFormat === "compact";/,
  );
  const density = readFileSync(join(webRoot, "lib/density.tsx"), "utf8");
  assert.match(
    density,
    /export function usePreferencesOptional\(\): Prefs \| null \{/,
  );
  // An explicit compact prop still renders compact with no provider.
  const compactHtml = renderToString(
    createElement(Money, { value: 139195, compact: true }),
  );
  assert.match(compactHtml, /₹1\.39L/);
  // And with no prop and no provider the figure stays full.
  const fullHtml = renderToString(createElement(Money, { value: 139195 }));
  assert.match(fullHtml, /₹1,39,195/);
});
