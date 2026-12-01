import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const shellCss = readFileSync(
  join(webRoot, "app/(module-one)/dashboard/dashboard.module.css"),
  "utf8",
);
const pillNav = readFileSync(join(webRoot, "components/pill-nav.tsx"), "utf8");
const readinessCard = readFileSync(
  join(webRoot, "app/(module-one)/dashboard/readiness-card.tsx"),
  "utf8",
);

// Fix 8 (1 Dec 2026) — page content alignment. The section rail is
// `fixed` and never reserves layout space, so the old
// `padding-left: 12rem` on .trackerBody at >=1280px only pushed
// every page's content right of centre (measured at 1792x899:
// main 192–1776, content 232–1736, centre 984 vs viewport centre
// 896 — 88px right), including the pages that render no rail at
// all. The content column is centred by .trackerMain's auto margins
// alone; the rail's labels hide below the width where they fit.

test("Fix 8: the shell reserves no space for the section rail", () => {
  // No left inset anywhere in the shared shell: the rail is fixed
  // and cannot own a layout column.
  assert.doesNotMatch(shellCss, /padding-left:\s*12rem/);
  const trackerBody = shellCss.slice(
    shellCss.indexOf(".trackerBody {"),
    shellCss.indexOf(".trackerMain {"),
  );
  assert.doesNotMatch(trackerBody, /padding-left/);
});

test("Fix 8: the content column is centred by auto margins", () => {
  const trackerMain = shellCss.slice(shellCss.indexOf(".trackerMain {"));
  assert.match(trackerMain, /margin-inline:\s*auto/);
  assert.match(
    trackerMain,
    /max-width:\s*calc\(\s*var\(--container-dashboard\)/,
  );
});

test("Fix 8: the section rail is fixed, so it cannot shift content", () => {
  const rail = pillNav.slice(pillNav.indexOf("export function SectionRail()"));
  // Fix 6 (follow-up): left-6, not left-4 — at left-4 the dots sat
  // at x≈12, hugging the edge so closely they read as half
  // off-screen in a 1792px screenshot; at left-6 they sit at x≈20.
  assert.match(rail, /fixed top-1\/2 left-6/);
  assert.match(rail, /hidden -translate-y-1\/2 xl:block/);
});

test("Fix 8: rail labels show only where they clear the centred column", () => {
  // At 1792px the centred column starts at x≈96 while the rail
  // labels reach x≈156, so labels would sit on top of the cards'
  // left edge. Below 1944px the rail is dots only; the label text
  // stays in the accessibility tree (sr-only, not display:none) so
  // the links keep their accessible names, and returns visually at
  // >=1944px, where the column starts at x>=172.
  const rail = pillNav.slice(pillNav.indexOf("export function SectionRail()"));
  assert.match(rail, /sr-only min-\[1944px\]:not-sr-only/);
  assert.doesNotMatch(rail, /min-\[1944px\]:hidden/);
});

test("Fix 8: the readiness 'N of 70 points' box wraps instead of clipping", () => {
  // The foundations box the "55.2 of 70 points" strong lives in
  // must wrap onto a second line on narrow cards rather than
  // overflowing (the card itself is overflow-hidden, so anything
  // wider than the card would be cut off at the edge).
  assert.match(
    readinessCard,
    /surface-inset flex flex-wrap items-center justify-between/,
  );
  assert.match(
    readinessCard,
    /\$\{foundations\.earned\} of \$\{foundations\.max\} points/,
  );
});
