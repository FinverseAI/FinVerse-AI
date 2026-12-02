import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const customizer = readFileSync(
  join(webRoot, "components/page-customizer.tsx"),
  "utf8",
);
const css = readFileSync(join(webRoot, "app/globals.css"), "utf8");

function read(path) {
  return readFileSync(join(webRoot, path), "utf8");
}

// Per-page customization (2 Dec 2026): a floating "Customize"
// button on every main page opens a drawer listing that page's cards
// by title, each with a show/hide switch, plus "Reset to default".
// Hidden ids persist in localStorage, keyed per route.

test("Customizer: the component persists hidden ids per route", () => {
  assert.match(customizer, /const STORAGE_PREFIX = "finverse-page-cards:";/);
  assert.match(customizer, /localStorage\.getItem\(STORAGE_PREFIX \+ route\)/);
  assert.match(
    customizer,
    /localStorage\.setItem\(\n\s+STORAGE_PREFIX \+ pathname,/,
  );
  assert.match(
    customizer,
    /localStorage\.removeItem\(STORAGE_PREFIX \+ pathname\)/,
  );
  assert.match(customizer, /usePathname\(\)/);
});

test("Customizer: cards are discovered by data-fv-card and hidden by a style rule", () => {
  assert.match(
    customizer,
    /document\.querySelectorAll<HTMLElement>\("\[data-fv-card\]"\)/,
  );
  assert.match(customizer, /MutationObserver/);
  assert.match(
    customizer,
    /#\$\{CSS\.escape\(id\)\} \{ display: none !important; \}/,
  );
  // Section headers hide their whole wrapper, so no empty gap is left.
  assert.match(
    customizer,
    /div:has\(> #\$\{CSS\.escape\(id\)\}\) \{ display: none !important; \}/,
  );
  assert.match(customizer, /role="switch"/);
  assert.match(customizer, /Reset to default/);
});

test("Customizer: the floating button sits below the Ask tag, above the pill nav", () => {
  const button = css.slice(css.indexOf(".fv-customize-button {"));
  assert.match(button, /position: fixed;/);
  assert.match(button, /right: 0;/);
  assert.match(button, /bottom: 8rem;/);
  assert.match(button, /z-index: 40;/);
  // The drawer and backdrop sit above the Ask tag (z-60) when open.
  assert.match(css, /\.fv-customize-drawer \{[\s\S]*?z-index: 70;/);
  assert.match(css, /\.fv-customize-backdrop \{[\s\S]*?z-index: 65;/);
});

test("Customizer: it is mounted in both shells and on settings + onboarding", () => {
  assert.match(
    read("app/(module-one)/dashboard/app-shell.tsx"),
    /<PageCustomizer \/>/,
  );
  assert.match(
    read("app/(module-two)/market/market-shell.tsx"),
    /<PageCustomizer \/>/,
  );
  assert.match(
    read("app/(module-one)/settings/page.tsx"),
    /<PageCustomizer \/>/,
  );
  assert.match(
    read("app/(module-one)/onboarding/page.tsx"),
    /<PageCustomizer \/>/,
  );
});

test("Customizer: every main page marks its essential cards", () => {
  const marked = (path, ids, marker = "data-fv-card=") => {
    const source = read(path);
    for (const id of ids) {
      assert.ok(source.includes(`id="${id}"`), `${path} must mark ${id}`);
      assert.ok(source.includes(marker), `${path} must carry ${marker} titles`);
    }
  };
  marked("app/(module-one)/dashboard/tracker-overview.tsx", [
    "top-spending-card",
    "net-worth-card",
    "metrics",
    "money-in-out",
    "expense-breakdown-card",
  ]);
  marked(
    "app/(module-one)/dashboard/dashboard.tsx",
    ["bills-due", "goals", "financial-insights"],
    "cardTitle=",
  );
  marked("app/bills/bills-view.tsx", [
    "bills-overview",
    "bills-forecast",
    "bills-month",
  ]);
  marked("app/transactions/transactions-view.tsx", [
    "transactions-filters",
    "transactions-list",
  ]);
  marked("app/goals/goals-view.tsx", ["goals-overview", "goals-grid"]);
  marked("app/readiness/readiness-view.tsx", [
    "readiness-score",
    "readiness-factors",
    "readiness-simulator",
    "readiness-exclusions",
  ]);
  marked("app/planning/planning-view.tsx", [
    "planning-glance",
    "planning-monthly",
    "planning-review",
  ]);
  marked("app/(module-two)/market/market-board.tsx", [
    "market-movers",
    "market-stocks",
  ]);
  marked("components/marketwatch-rail.tsx", ["market-watchlist"]);
  marked("app/(module-two)/market/holdings.tsx", [
    "portfolio-featured",
    "portfolio-holdings",
  ]);
  marked("app/(module-one)/settings/settings-form.tsx", [
    "settings-profile",
    "settings-display",
    "settings-notifications",
    "settings-export",
    "settings-delete",
  ]);
  marked("app/(module-one)/onboarding/onboarding-form.tsx", [
    "onboarding-complete",
    "onboarding-step-0",
    "onboarding-step-1",
    "onboarding-step-2",
  ]);
});

test("Customizer: existing section ids are untouched", () => {
  const dashboard = read("app/(module-one)/dashboard/dashboard.tsx");
  assert.match(dashboard, /id="bills-due"/);
  assert.match(dashboard, /id="goals"/);
  assert.match(dashboard, /id="financial-insights"/);
  const tracker = read("app/(module-one)/dashboard/tracker-overview.tsx");
  assert.match(tracker, /id="money-in-out"/);
  assert.match(tracker, /id="expense-breakdown"/);
});

test("Customizer: mounted on the dashboard itself, not only in the revamp shell", () => {
  // The Dashboard component renders its own layout (it does not use
  // the revamp AppShell), so the customizer must mount there directly
  // — otherwise the main page has no Customize button at all.
  const dashboard = readFileSync(
    join(webRoot, "app/(module-one)/dashboard/dashboard.tsx"),
    "utf8",
  );
  assert.match(
    dashboard,
    /import \{ PageCustomizer \} from "\.\.\/\.\.\/\.\.\/components\/page-customizer";/,
  );
  assert.match(dashboard, /<PageCustomizer \/>/);
});
