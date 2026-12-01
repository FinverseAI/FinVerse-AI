import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const css = readFileSync(
  join(webRoot, "app/(module-one)/dashboard/tracker-overview.module.css"),
  "utf8",
);
const tsx = readFileSync(
  join(webRoot, "app/(module-one)/dashboard/tracker-overview.tsx"),
  "utf8",
);

function block(source, selector) {
  const start = source.indexOf(selector);
  assert.ok(start > -1, `expected ${selector} in the source`);
  return source.slice(start, source.indexOf("}", start));
}

// Fix 6 (1 Dec 2026) — dashboard hero empty space. The .hero row
// holds the Sparkline ("Recorded balance trend") on the left and
// the tall net-worth bankCard on the right; the spark used to span
// both columns at 57% width, pinned to the bottom with a 4.5rem
// chart, so most of the left column was empty cream and the chart
// sat low (and its right ~7% slid under the card). The spark now
// owns column 1 at full width and its chart flexes to the row
// height, so the row reads as one composed hero.

test("Fix 6: the spark owns the left column, full width", () => {
  const spark = block(css, ".spark {");
  assert.match(spark, /grid-area:\s*1 \/ 1;/);
  assert.doesNotMatch(spark, /1 \/ 1 \/ 2 \/ -1/);
  assert.match(spark, /width:\s*100%;/);
  assert.doesNotMatch(spark, /width:\s*57%/);
  assert.match(spark, /display:\s*flex;/);
  assert.match(spark, /flex-direction:\s*column;/);
});

test("Fix 6: the trend chart flexes to the hero row height", () => {
  const svg = block(css, ".spark svg {");
  assert.match(svg, /flex:\s*1;/);
  assert.match(svg, /min-height:\s*11rem;/);
  assert.doesNotMatch(svg, /height:\s*4\.5rem;/);
});

test("Fix 6: the net-worth card still owns the right column", () => {
  const card = block(css, ".bankCard {");
  assert.match(card, /grid-area:\s*1 \/ 2;/);
});

test("Fix 6: the chart data and scale are untouched", () => {
  // The steep-drop-then-flat shape is the real demo data (balance
  // fell fast early in December, then flattened) — the fix is
  // layout only. The viewBox and the min/max mapping must be
  // exactly as before.
  assert.ok(tsx.includes('viewBox="0 0 272 70"'));
  assert.ok(tsx.includes('preserveAspectRatio="none"'));
  assert.ok(tsx.includes("58 - ((balance - min) / range) * 48"));
  assert.ok(tsx.includes("Recorded balance trend"));
});

test("Fix 6: the empty state centres instead of pinning to the bottom", () => {
  const empty = block(css, '.spark[data-empty="true"] {');
  assert.match(empty, /justify-content:\s*center;/);
  assert.doesNotMatch(empty, /align-content:\s*center;/);
});
