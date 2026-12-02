import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const css = readFileSync(join(webRoot, "app/globals.css"), "utf8");
const trackerCss = readFileSync(
  join(webRoot, "app/(module-one)/dashboard/tracker-overview.module.css"),
  "utf8",
);

// Sage light cards on every app page (2 Dec 2026): the dashboard's
// sage treatment extends to the revamp shell (#page-content: bills,
// transactions, goals, readiness, planning), the market shell
// (#market-content), settings and onboarding — essential cards only.
// Dark mode is untouched (these rules are all [data-theme="light"]).

test("Sage: every app page root flips paper + surface to sage in light", () => {
  for (const root of [
    "#dashboard-content",
    "#page-content",
    "#market-content",
    ".settings-shell",
    ".onboarding-shell",
  ]) {
    assert.ok(
      css.includes(`[data-theme="light"] ${root}`),
      `expected a light-mode sage rule for ${root}`,
    );
  }
  assert.match(css, /--color-fv-paper: var\(--color-fv-sage\);/);
  assert.match(css, /--color-dash-surface: var\(--color-fv-sage\);/);
  assert.match(css, /--color-fv-muted: #43524b;/);
  // No dark-mode sage rule anywhere.
  assert.doesNotMatch(css, /\[data-theme="dark"\][\s\S]{0,200}--color-fv-sage/);
});

test("Sage: dialogs and the guest notice stay paper in light mode", () => {
  assert.match(css, /\[data-theme="light"\] \.glass-dialog \{/);
  assert.match(
    css,
    /\[data-theme="light"\] #page-content > p\[role="note"\] \{/,
  );
});

test("Sage: the readiness score hero flips to sage in light mode", () => {
  assert.match(css, /\.readiness-score-card \{\n {2}background: #122d28;\n\}/);
  assert.match(
    css,
    /\[data-theme="light"\] \.readiness-score-card \{\n {2}background: var\(--color-fv-sage\);/,
  );
  const readiness = readFileSync(
    join(webRoot, "app/readiness/readiness-view.tsx"),
    "utf8",
  );
  assert.doesNotMatch(readiness, /bg-\[#122d28\]/);
  assert.doesNotMatch(readiness, /text-\[#a8b5a0\]/);
});

// Density scale (2 Dec 2026): Comfortable and Compact are visibly
// different layouts. Compact is dense (8px cards, 32px rows, smaller
// radii + fonts); Comfortable is airy (28–32px cards, 64px rows,
// larger radii + fonts). The base (20px / 16px / 56px) sits between.

test("Density: Compact is clearly dense", () => {
  assert.match(
    css,
    /\[data-density="compact"\] \.dash-panel \{\n {2}padding: 0\.5rem;/,
  );
  assert.match(
    css,
    /\[data-density="compact"\] table tr \{\n {2}height: 2rem;/,
  );
  assert.match(
    css,
    /\[data-density="compact"\] #dashboard-content \.p-5:not\(\.glass-dialog\),[\s\S]*?padding: 0\.5rem;/,
  );
  assert.match(css, /--radius-panel: 0\.5rem;/);
  assert.match(css, /--fv-radius-card: 0\.75rem;/);
  assert.match(
    css,
    /\[data-density="compact"\] \.fv-section-title \{\n {2}font-size: 0\.9375rem;/,
  );
  assert.match(
    css,
    /\[data-density="compact"\] \.month-pills button \{\n {2}padding: 0\.25rem 0\.625rem;/,
  );
  // The tracker panels step down too (CSS-module classes, :global).
  assert.match(
    trackerCss,
    /:global\(\[data-density="compact"\]\) \.panel \{\n {2}padding: 0\.5rem;/,
  );
  assert.match(
    trackerCss,
    /:global\(\[data-density="compact"\]\) \.ratio \{\n {2}font-size: clamp\(1\.5rem, 1\.8vw, 1\.75rem\);/,
  );
});

test("Density: Comfortable is clearly airy", () => {
  assert.match(
    css,
    /\[data-density="comfortable"\] \.dash-panel \{\n {2}padding: 1\.75rem;/,
  );
  assert.match(
    css,
    /\[data-density="comfortable"\] table tr \{\n {2}height: 4rem;/,
  );
  assert.match(
    css,
    /\[data-density="comfortable"\] #dashboard-content \.p-5:not\(\.glass-dialog\),[\s\S]*?padding: 2rem;/,
  );
  assert.match(
    css,
    /\[data-density="comfortable"\] #dashboard-content \.space-y-4 > :not\(:last-child\),[\s\S]*?margin-block-end: 1\.5rem;/,
  );
  assert.match(css, /--radius-panel: 1\.25rem;/);
  assert.match(css, /--fv-radius-card: 2rem;/);
  assert.match(
    css,
    /\[data-density="comfortable"\] \.fv-section-title \{\n {2}font-size: 1\.25rem;/,
  );
  assert.match(
    css,
    /\[data-density="comfortable"\] \.month-pills button \{\n {2}padding: 0\.5rem 1rem;/,
  );
  assert.match(
    trackerCss,
    /:global\(\[data-density="comfortable"\]\) \.panel \{\n {2}padding: 1\.75rem;/,
  );
  assert.match(
    trackerCss,
    /:global\(\[data-density="comfortable"\]\) \.ratio \{\n {2}font-size: clamp\(2\.25rem, 2\.6vw, 2\.75rem\);/,
  );
});

test("Density: the mechanism is unchanged (data-density on <html>)", () => {
  const density = readFileSync(join(webRoot, "lib/density.tsx"), "utf8");
  assert.match(
    density,
    /document\.documentElement\.dataset\.density = density;/,
  );
  assert.match(density, /useState<Density>\("comfortable"\)/);
});

test("Readability: section headers sit on the cream background, so they use on-canvas ink", () => {
  // Found by the CDP contrast probe (2 Dec 2026): FvSectionHeader used
  // text-fv-ink / text-fv-muted, which is off-white / a8b5a0 in
  // dark-app mode — invisible on the cream page background (1.01:1).
  // text-on-canvas is identical in light mode and forest on cream in
  // dark-app mode.
  const fvMoney = readFileSync(
    join(webRoot, "components/fv-money.tsx"),
    "utf8",
  );
  assert.match(
    fvMoney,
    /<h2 className="font-fv-serif text-fv-section text-on-canvas">/,
  );
  assert.doesNotMatch(
    fvMoney,
    /<h2 className="font-fv-serif text-fv-section text-fv-ink">/,
  );
  assert.match(fvMoney, /text-on-canvas-muted">\n\s+\{num\}/);
});

test("Readability: market card text uses card ink, not page ink", () => {
  // Found by the CDP contrast probe (2 Dec 2026): plain headings,
  // tickers and prices inside market cards inherited the shell's
  // forest page ink in dark-app mode (1.19:1 on the forest card), and
  // dash-muted secondary text only reached 3.82:1 there.
  assert.match(
    css,
    /#market-content :is\(\.dash-panel, \.benchmark\) \{\n {2}color: var\(--color-fv-ink\);/,
  );
  assert.match(css, /\.text-dash-muted,/);
  assert.match(css, /\.desk-muted,/);
  assert.match(css, /\.fv-freshness,/);
  // Benchmark cards are article.benchmark, not .dash-panel — the
  // first probe round (196 bad) only fell to 25 because the rule
  // missed them; the second round covers both card shapes.
  assert.match(css, /#market-content :is\(\.dash-panel, \.benchmark\)/);
  // The status pill sits on the cream background, so its green/red
  // take the light tokens in dark-app mode (1.64:1 / 1.88:1 before).
  assert.match(
    css,
    /#market-content\n {2}\.market-status\n {2}\.market-negative \{\n {2}color: #a13a45;/,
  );
  assert.match(
    css,
    /#market-content\n {2}\.market-status\n {2}\.market-positive \{\n {2}color: #236844;/,
  );
});

test("Readability: the transactions rules link and the settings red use on-canvas / light red", () => {
  const transactions = readFileSync(
    join(webRoot, "app/transactions/transactions-view.tsx"),
    "utf8",
  );
  assert.match(
    transactions,
    /text-on-canvas"\n {12}href="\/transactions\/rules"/,
  );
  assert.match(
    css,
    /\[data-theme="dark"\]:not\(:has\(\.landing-page\)\) \.settings-shell,[\s\S]*?--color-dash-red: #a13a45;/,
  );
});

test("Readability: desk labels, ranking headings, watch status and the marquee", () => {
  // Third CDP contrast-probe round (2 Dec 2026): the Ranking h4s and
  // screener filter labels use .desk-label / .market-ranking h4
  // (dash-muted, 3.82:1 on forest cards), the watchlist status uses
  // .watch-status (same), and the data-source marquee uses fv-muted
  // (1.99:1 on the cream background). The watch-status hit state
  // keeps its accent green — the muted rule excludes it.
  assert.match(css, /\.desk-label,/);
  assert.match(css, /\.market-ranking h4,/);
  assert.match(css, /\.watch-status:not\(\[data-hit="true"\]\),/);
  assert.match(css, /\.screen-fields label,/);
  assert.match(css, /\.advanced-screen summary,/);
  assert.match(css, /#market-content \.fv4-wordmark \{\n {2}color: #5f6b6a;/);
  const holdings = readFileSync(
    join(webRoot, "app/(module-two)/market/holdings.tsx"),
    "utf8",
  );
  assert.match(
    holdings,
    /<p className="mt-3 text-xs leading-5 text-on-canvas-muted">/,
  );
  const optimizer = readFileSync(
    join(webRoot, "app/(module-two)/market/optimizer.tsx"),
    "utf8",
  );
  assert.match(
    optimizer,
    /<p className="mt-3 text-sm leading-6 text-on-canvas-muted">/,
  );
});
