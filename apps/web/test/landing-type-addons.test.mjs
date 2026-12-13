// 13 Dec 2026 typography add-ons: four display tokens, one italic
// accent word per headline, weight-on-scroll, numbered sections.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const css = read("app/(module-one)/landing.module.css");
const globals = read("app/globals.css");

test("display type uses exactly four tokens", () => {
  for (const t of ["hero", "display", "title", "heading"]) {
    assert.match(globals, new RegExp(`--text-fv-${t}:`), `--text-fv-${t}`);
  }
});

test("each headline has at most one italic accent word", () => {
  const files = [
    "app/(module-one)/landing-page.tsx",
    "app/(module-one)/landing-tour.tsx",
    "app/(module-one)/landing-preview.tsx",
    "app/(module-one)/proof-strip.tsx",
  ];
  let total = 0;
  for (const f of files) {
    for (const h of read(f).matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)) {
      const n = (h[1].match(/styles\.accent/g) || []).length;
      assert.ok(n <= 1, `${f}: more than one accent in a headline`);
      total += n;
    }
  }
  assert.equal(total, 4, "four headlines carry an accent word");
  assert.match(css, /\.accent\s*\{[^}]*font-style:\s*italic/);
});

test("weight on scroll settles at 700 and needs no extra animation", () => {
  assert.match(
    css,
    /\.sectionTitle\s*\{\s*font-weight:\s*calc\(700 - var\(--fv-enter\) \* 200\)/,
  );
  // --fv-enter starts at 0, so with reduced motion titles stay 700.
  assert.match(css, /@property --fv-enter\s*\{[^}]*initial-value:\s*0/);
});

test("section numbers come from a CSS counter, hidden from screen readers", () => {
  assert.match(css, /counter-reset:\s*fv-section/);
  assert.match(
    css,
    /content:\s*counter\(fv-section, decimal-leading-zero\)[^;]*\/\s*""/,
  );
});
