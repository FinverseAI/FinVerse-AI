import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

// Editorial bands, inside pages (2 Dec 2026): the dashboard test pins
// the dashboard's sequence; this file pins the other seven pages.
// Bands are found in file order, so the sequence is the visual order.
const bandsOf = (source) =>
  [...source.matchAll(/fv-band fv-band--(\w+)/g)].map((match) => match[1]);

test("editorial bands: transactions is cream (filters), sage (list), paper (spending analysis)", () => {
  const source = readSource("app/transactions/transactions-view.tsx");
  assert.deepEqual(bandsOf(source), ["cream", "sage", "paper"]);
  // The filter and list cards flatten onto their bands; the list keeps
  // its overflow guard (the table must stay unclipped) and its marker.
  assert.doesNotMatch(
    source,
    /id="transactions-filters"[\s\S]{0,200}rounded-\[22px\]/,
  );
  assert.match(
    source,
    /id="transactions-list"[\s\S]{0,200}className="overflow-hidden"/,
  );
  // The row hover was paper (invisible on sage) — now a subtle ink wash.
  assert.match(source, /hover:bg-fv-ink\/\[0\.04\]/);
  assert.doesNotMatch(source, /hover:bg-fv-paper/);
  // The print-only summary and the CSV/print buttons stay outside the
  // bands, untouched.
  assert.match(source, /className="print-summary"/);
  assert.match(source, /Download CSV/);
  assert.match(source, /Print summary/);
});

test("editorial bands: bills is cream (overview), sage (list), paper (payment)", () => {
  const source = readSource("app/bills/bills-view.tsx");
  assert.deepEqual(bandsOf(source), ["cream", "sage", "paper"]);
  // The Sort label takes the band ink token — text-on-canvas is forest
  // in dark mode and vanishes on the dark sage (1.19:1). (Hierarchy
  // pass, 3 Dec 2026: the label is text-sm — form labels are 14px.)
  assert.doesNotMatch(source, /text-on-canvas-muted/);
  assert.match(
    source,
    /<label className="flex items-center gap-2 text-sm text-fv-muted">/,
  );
  // Overview, forecast and month flatten; the payment form is a direct
  // child of the paper band, so its card chrome and padding go.
  assert.match(
    source,
    /id="bills-overview"[\s\S]{0,200}className="text-fv-ink"/,
  );
  assert.match(
    source,
    /id="bills-month"[\s\S]{0,200}className="mt-3 text-fv-ink"/,
  );
});

test("editorial bands: goals index is cream (overview) then sage (grid)", () => {
  const source = readSource("app/goals/goals-view.tsx");
  assert.deepEqual(bandsOf(source), ["cream", "sage"]);
  // Goal cards flatten into rows: hairline dividers, a subtle ink
  // hover, no rounded/border/background of their own. Gauge, figures,
  // milestone bar, "Goal reached" pill and next-milestone text stay.
  assert.doesNotMatch(
    source,
    /rounded-\[22px\] border border-fv-hairline bg-fv-paper p-5 text-fv-ink transition-colors/,
  );
  assert.match(source, /border-b border-fv-hairline p-5 text-fv-ink/);
  assert.match(source, /LiquidGauge/);
  assert.match(source, /Goal reached/);
  assert.match(source, /Next milestone:/);
});

test("editorial bands: goal detail is forest (hero) then sage (progress)", () => {
  const source = readSource("app/goals/[id]/goal-view.tsx");
  assert.deepEqual(bandsOf(source), ["forest", "sage"]);
  // The hero is forest, not cream: its text is hardcoded #f4f6f1 /
  // #a8b5a0, which only reads on forest — on cream the hero would
  // have to stay a boxed dark panel. Its own background goes.
  assert.doesNotMatch(source, /bg-\[#122d28\]/);
  assert.match(source, /aria-label=\{`\$\{goal\.name\} overview`\}/);
  // The per-goal Ask AI button (and its prefill dispatch) is untouched.
  assert.match(source, /Ask AI about this goal/);
  assert.match(source, /goalAskContext/);
  // The two grid sections keep their padding, nested in the band.
  assert.match(
    source,
    /className="p-5 text-fv-ink"\s+aria-label="Goal progress"/,
  );
  assert.match(
    source,
    /className="p-5 text-fv-ink"\s+aria-label="Contribution history"/,
  );
});

test("editorial bands: readiness is cream, sage, paper, forest", () => {
  const source = readSource("app/readiness/readiness-view.tsx");
  assert.deepEqual(bandsOf(source), ["cream", "sage", "paper", "forest"]);
  // Explain and simulator are direct children of their bands: no card
  // chrome, no padding of their own.
  assert.match(
    source,
    /id="readiness-explain"[\s\S]{0,200}className="text-fv-ink"/,
  );
  assert.match(
    source,
    /id="readiness-simulator"[\s\S]{0,200}className="text-fv-ink"/,
  );
  // The explain flow is untouched — button, guest fallback and cancel.
  assert.match(source, /Explain my score/);
  assert.match(source, /AI explanations aren't set up yet/);
  // The loading skeletons are transient and stay exactly as they were.
  assert.match(
    source,
    /animate-pulse rounded-\[22px\] border border-fv-hairline bg-fv-paper p-5/,
  );
});

test("editorial bands: planning is cream (glance) then sage (detail grid)", () => {
  const source = readSource("app/planning/planning-view.tsx");
  assert.deepEqual(bandsOf(source), ["cream", "sage"]);
  // The three sections without a data-fv-card marker are stripped in
  // JSX; the two marked ones flatten via the globals rule.
  for (const label of [
    "Your goals in the plan",
    "How we plan your month",
    "Tax and compliance, coming soon",
  ]) {
    assert.match(
      source,
      new RegExp(`className="p-5 text-fv-ink"\\s+aria-label="${label}"`),
    );
  }
  // Allocation inputs, Balance-to-surplus and the review checks stay.
  assert.match(source, /Balance to surplus/);
  assert.match(source, /aria-label=\{`\$\{item\.label\} amount in rupees`\}/);
  assert.match(source, /Every rupee of surplus has a job/);
  // The no-profile notice stays as-is, outside the bands.
  assert.match(
    source,
    /Complete your financial profile to build your monthly plan/,
  );
});

test("editorial bands: settings is light bands only, pinned light", () => {
  const source = readSource("app/(module-one)/settings/settings-form.tsx");
  // Cashfree Phase B/C/E: the Billing section is its own paper band
  // between bank (cream) and display (sage). The cycle still
  // alternates with no two adjacent bands the same. Week 2 (20 Dec
  // 2026) adds the cream Security band right after Billing; week 7
  // (21 Dec 2026) the paper Account activity band after Security.
  assert.deepEqual(bandsOf(source), [
    "cream",
    "paper",
    "cream",
    "paper",
    "sage",
    "paper",
    "cream",
    "sage",
  ]);
  assert.doesNotMatch(source, /fv-band--forest/);
  // The shell forces light dash text in both themes, so the dark-mode
  // band overrides would make the text invisible — each band pins its
  // light background inline.
  assert.match(source, /fv-band--cream"[\s\S]{0,80}background: "#faf6ec"/);
  assert.match(source, /fv-band--sage"[\s\S]{0,80}background: "#c7d3ba"/);
  assert.match(source, /fv-band--paper"[\s\S]{0,80}background: "#fdfbf5"/);
  // Density toggle and theme controls are untouched.
  assert.match(source, /<DensityToggle \/>/);
  assert.match(source, /setThemePreference/);
});

test("editorial bands: market bands the middle column only", () => {
  const market = readSource("app/(module-two)/market/market.tsx");
  const board = readSource("app/(module-two)/market/market-board.tsx");
  const css = readSource("app/globals.css");
  const marketCss = readSource("app/(module-two)/market/market.css");
  // Benchmarks is the cream band; breadth/sectors sage, rankings
  // paper, all-stocks forest. The rails are never banded.
  assert.deepEqual(bandsOf(market), ["cream"]);
  assert.deepEqual(bandsOf(board), ["sage", "paper", "forest"]);
  assert.match(board, /className="market-main fv-band fv-band--sage"/);
  assert.match(board, /className="market-rankings fv-band fv-band--paper"/);
  // All-stocks is a forest band WRAPPING the section (a band that IS
  // a panel keeps the module panel surface — see market.css); the
  // section itself stays a dash-panel for the ink rule.
  assert.match(board, /className="fv-band fv-band--forest"/);
  assert.match(board, /id="market-stocks"[\s\S]{0,200}className="dash-panel"/);
  // The market status line was removed 9 Dec 2026; the mood gauge
  // still precedes the benchmarks band.
  assert.doesNotMatch(market, /MarketStatusPill/);
  assert.ok(
    market.indexOf("<MoodGauge") < market.indexOf("fv-band fv-band--cream"),
    "mood gauge must precede the benchmarks band",
  );
  assert.doesNotMatch(market, /text-on-canvas-muted/);
  // Benchmark articles flatten via the globals rule (skeletons keep
  // their shimmer); the forest row-actions take the band ink; the
  // banded dash-panels flatten via the doubled-class market.css rule
  // (the globals rule ties 0,2,0 with the module panel rule).
  assert.match(css, /\.fv-band \.benchmark:not\(\.skeleton-block\)/);
  assert.match(marketCss, /\.fv-band \.dash-panel\.dash-panel \{/);
  assert.match(marketCss, /\.fv-band--forest \.row-actions :is\(a, button\)/);
  // The bands touch: the density rules put margin-block-end on
  // .space-y-3 children at (1,3,0) and the globals kill rule cannot
  // reach these bands (grandchildren of #market-content), so
  // market.css answers at (1,4,0) in BOTH densities — cream, the
  // layout wrapper and the rankings band are zeroed; the forest band
  // keeps its gap before the DataSourceMarquee.
  assert.match(
    marketCss,
    /\[data-density="comfortable"\] #market-content \.space-y-3 > \.fv-band--cream/,
  );
  assert.match(
    marketCss,
    /\[data-density="compact"\] #market-content \.space-y-3 > \.market-rankings/,
  );
  assert.doesNotMatch(
    marketCss,
    /\.space-y-3 > \.fv-band--forest \{\s*margin-block-end: 0/,
  );
  // Stretch fix (3 Dec 2026, Vivek's call): the sage band stretches
  // to the news rail's height, so no page-background seam shows
  // between the sage and paper bands where the rail overhangs it.
  // The grid is align-items: start, so the stretch must be explicit
  // on the band itself.
  assert.match(
    marketCss,
    /\.market-layout > \.market-main \{\s*align-self: stretch;/,
  );
  // Global Top 10, movers and the all-stocks table are all still here.
  assert.match(board, /<GlobalTop10 \/>/);
  assert.match(board, /<MoversDeck /);
  assert.match(board, /<StockTable/);
});
