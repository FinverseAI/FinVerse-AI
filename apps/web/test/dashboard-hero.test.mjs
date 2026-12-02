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

// Top spending (2 Dec 2026) — replaces the balance-trend sparkline
// in the hero's left column. The sparkline's solid-black area fill
// read as a black blob in both themes, so it is gone entirely: the
// component, its hero usage and its CSS. The same slot now holds a
// "Top spending" panel (top 3 expense groups for the selected month,
// each with a share bar, plus a link to the expense breakdown).

test("Top spending: the sparkline is fully gone", () => {
  assert.doesNotMatch(tsx, /function Sparkline/);
  assert.doesNotMatch(tsx, /<Sparkline/);
  assert.doesNotMatch(tsx, /Recorded balance trend/);
  assert.doesNotMatch(tsx, /sparkArea|sparkLine/);
  assert.doesNotMatch(css, /\.spark \{/);
  assert.doesNotMatch(css, /\.sparkArea/);
  // A selector rule, not the word in a comment (the removal is
  // documented in a comment that names .sparkLine).
  assert.doesNotMatch(css, /\.sparkLine\s*[,{]/);
  assert.doesNotMatch(css, /\.spark svg/);
  // The shared chart rule keeps the other strokes (BalanceDevelopment
  // still uses .gridline); only the spark entry is removed.
  assert.match(css, /\.gridline,/);
  assert.doesNotMatch(css, /\.sparkLine,/);
});

test("Top spending: the panel owns the hero's left column", () => {
  const panel = block(css, ".topSpending {");
  assert.match(panel, /grid-area:\s*1 \/ 1;/);
  assert.match(panel, /display:\s*flex;/);
  assert.match(panel, /flex-direction:\s*column;/);
  // The bank card still owns the right column.
  const card = block(css, ".bankCard {");
  assert.match(card, /grid-area:\s*1 \/ 2;/);
});

test("Top spending: top 3 groups by total, zero totals skipped", () => {
  assert.match(tsx, /function TopSpending/);
  assert.match(
    tsx,
    /\.filter\(\(\{ total: groupTotal \}\) => groupTotal > 0\)/,
  );
  assert.match(tsx, /\.sort\(\(a, b\) => b\.total - a\.total\)/);
  assert.match(tsx, /\.slice\(0, 3\)/);
  assert.match(
    tsx,
    /<TopSpending\s+data=\{data\}\s+month=\{month\}\s+available=\{available\}\s+previousExpenses=\{previousMonthExpenses\}\s+previousMonth=\{shiftMonth\(month, -1\)\}\s+\/>/,
  );
});

test("Top spending: heading, month scope, share bars, breakdown link", () => {
  assert.ok(tsx.includes('<h2 id="top-spending">Top spending</h2>'));
  assert.ok(tsx.includes("{scopeLabel(month)}"));
  assert.match(tsx, /topSpendingTrack/);
  assert.match(tsx, /groupTotal \/ total\) \* 100/);
  assert.ok(tsx.includes('href="#expense-breakdown"'));
  assert.ok(tsx.includes("View breakdown →"));
  assert.ok(tsx.includes("No expenses recorded for this month."));
});

test("Top spending: the amounts count up on mount", () => {
  assert.match(
    tsx,
    /<AnimatedNumber\s+value=\{groupTotal\}\s+format=\{money\}\s+from=\{0\}/,
  );
});
