import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { stubProfileData } from "./fixtures.mjs";

await register("./tsx-loader.mjs", import.meta.url);

const render = (element) => renderToString(element);
const dash = "../app/(module-one)/dashboard";
const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const Dashboard = (await import(`${dash}/dashboard.tsx`)).default;
const source = readSource("app/(module-one)/dashboard/dashboard.tsx");
const insightsSource = readSource(
  "app/(module-one)/dashboard/finance-insights.tsx",
);
const stripSource = readSource("app/(module-one)/dashboard/widgets-strip.tsx");

test("dashboard restructure (1 Dec 2026): one vertical rhythm — tools, hero, §02–§04", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  // The activity tools sit at the top, above the hero — never mid-page.
  const toolsAt = html.indexOf("FinVerse activity tools");
  const heroAt = html.indexOf("Your money");
  assert.ok(toolsAt > -1 && heroAt > -1);
  assert.ok(toolsAt < heroAt, "activity tools must precede the hero");
  assert.ok(source.indexOf("<Header") < source.indexOf("<TrackerOverview"));
  // The hero (§01 Overview) is clearly first, then the numbered
  // sections in order: Bills & transactions, Goals at a glance,
  // Insights. The duplicates are gone — no Portfolio, Spending
  // analysis, Cash flow history or on-page Ask panel.
  const order = ["bills-due", "goals", "financial-insights"];
  let previous = heroAt;
  for (const id of order) {
    const at = html.indexOf(`id="${id}"`);
    assert.ok(at > -1, `expected section ${id}`);
    assert.ok(at > previous, `section ${id} is out of order`);
    previous = at;
  }
  for (const gone of ["portfolio", "spending", "cash-flow", "ask-finverse"]) {
    assert.ok(
      !html.includes(`id="${gone}"`),
      `expected section ${gone} to be gone`,
    );
  }
  // Every section is numbered, 02–04 in sequence (the hero is §01
  // Overview by position — data-fv-section="Overview" on the root).
  const nums = ["02", "03", "04"];
  let prevNum = -1;
  for (const num of nums) {
    const at = source.indexOf(`num="${num}"`);
    assert.ok(at > -1, `expected num="${num}"`);
    assert.ok(at > prevNum, `num="${num}" is out of order`);
    prevNum = at;
    assert.ok(html.includes(`>${num}<`), `expected ${num} in the render`);
  }
  // No §05–§08 and no #insights deep-link target remain.
  for (const num of ["05", "06", "07", "08"]) {
    assert.ok(!source.includes(`num="${num}"`), `expected num="${num}" gone`);
  }
  assert.ok(!html.includes('id="insights"'), "expected #insights gone");
});

test("dashboard restructure: the widgets are folded into their sections", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  // No unlabelled strip floating between sections.
  assert.doesNotMatch(html, /Live widgets/);
  assert.doesNotMatch(source, /WidgetsStrip/);
  assert.doesNotMatch(stripSource, /export default/);
  // The receipt lives in §02 (after bills-due, before goals); the
  // budget gauge and the net-flow candles are gone with the Goals
  // manager and the Cash flow section (their pages own them now).
  // (Their content is covered by the standalone widget test.)
  const receiptAt = source.indexOf("<UpiReceiptWidget");
  assert.ok(receiptAt > source.indexOf('id="bills-due"'));
  assert.ok(receiptAt < source.indexOf('id="goals"'));
  assert.ok(!source.includes("<BudgetGaugeWidget"));
  assert.ok(!source.includes("<NetFlowWidget"));
  // §03 is the compact goals strip: the GoalProgress bars plus a
  // "View all goals" link to the Goals page, after goals and before
  // financial-insights.
  const stripAt = source.indexOf("<GoalProgress");
  assert.ok(stripAt > source.indexOf('id="goals"'));
  assert.ok(stripAt < source.indexOf('id="financial-insights"'));
  assert.ok(html.includes("View all goals"));
  assert.ok(html.includes('href="/goals"'));
});

test("dashboard restructure: cash flow and the Ask panel are gone, insights is §04", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  // No important card hides inside a collapsed element any more.
  assert.doesNotMatch(html, /<details/);
  assert.doesNotMatch(html, /Cash flow history and planned expenses/);
  assert.doesNotMatch(source, /<details/);
  // The Cash flow section and the on-page Ask panel are removed
  // outright — their cards live on their own pages / globally. (The
  // reorganisation comment still names them, so these assert the JSX
  // render is gone, not the words.)
  assert.doesNotMatch(source, /<BalanceBreakdownCard/);
  assert.doesNotMatch(source, /<ExpenseBreakdownCard/);
  assert.doesNotMatch(source, /<NetFlowWidget/);
  assert.doesNotMatch(source, /<AiChat/);
  assert.doesNotMatch(source, /<ReadinessCard/);
  assert.doesNotMatch(source, /<SpendingAnalysis/);
  assert.doesNotMatch(source, /<PortfolioSection/);
  // FinanceInsights carries no second heading of its own — its title
  // is the dashboard's numbered §04 header.
  assert.doesNotMatch(insightsSource, /PanelHeading/);
  assert.match(source, /num="04"\s*\n\s*title="Financial insights"/);
});

test("dashboard restructure: one section gap, one card gap, one content width", () => {
  // Top-level blocks are separated by one gap (space-y-4 on the main);
  // the sections themselves are editorial bands (2 Dec 2026): each
  // top-level section is one .fv-band with the alternating background
  // sequence cream → sage → paper → forest → cream, and the gap
  // between bands is zero (bands touch; the margin-kill rule in
  // globals.css removes the main's space-y-4 margin between them).
  // Inside a band the card gap is gap-2 (compact rhythm, 9 Dec 2026);
  // band padding and the header gap are tightened dashboard-scoped in
  // dashboard.module.css, so other banded pages keep the globals values.
  assert.match(source, /className={`\$\{styles\.trackerMain\} space-y-4`}/);
  const bands = [...source.matchAll(/className="fv-band fv-band--(\w+)"/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(bands, ["cream", "sage", "paper", "forest", "cream"]);
  assert.doesNotMatch(source, /className="space-y-4"/);
  // One content width: every section lives inside the same centred
  // trackerMain column — no section sets its own width.
  assert.doesNotMatch(source, /max-w-|w-full.*mx-auto/);
});
