import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

// The transactions page confirms deletes with the shared toast system,
// which the root layout provides in the app — wrap that render here.
const { ToastProvider } = await import("../lib/toast.tsx");

// A4 restore (2 Dec 2026): the goal detail page opens the global AI
// chat via useAiChat, which throws outside the provider the root
// layout renders — wrap the render here.
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");
const { todayIst } = await import("../lib/market.ts");

const ReadinessPage = (await import("../app/readiness/page.tsx")).default;
const PlanningPage = (await import("../app/planning/page.tsx")).default;
const TransactionsPage = (await import("../app/transactions/page.tsx")).default;
const RulesPage = (await import("../app/transactions/rules/page.tsx")).default;
const BillsPage = (await import("../app/bills/page.tsx")).default;
const GoalsPage = (await import("../app/goals/page.tsx")).default;
const GoalPage = (await import("../app/goals/[id]/page.tsx")).default;
const DashboardPage = (await import("../app/(module-one)/dashboard/page.tsx"))
  .default;

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("the readiness page renders the score ring shell and the honest history note", async () => {
  const html = render(await ReadinessPage());
  assert.match(html, /Investment readiness/);
  assert.match(html, /Loading your readiness score/);
  // Phase 1: navigation lives in the pill nav now — the view itself
  // carries no dashboard link — and light is the default canvas.
  assert.match(html, /data-theme="light"/);
  assert.doesNotMatch(html, /href="\/dashboard"/);
});

test("the planning page renders a balanced monthly plan", async () => {
  const html = render(await PlanningPage());
  assert.match(html, /Your monthly plan/);
  assert.match(html, /Balanced — every rupee of surplus has a job/);
  assert.match(html, /Tax &amp; Compliance/);
  assert.match(html, /Coming soon — not built yet/);
  assert.match(html, /Emergency fund/);
});

test("the transactions page renders filters with the month in the URL", async () => {
  const html = render(
    createElement(
      ToastProvider,
      null,
      await TransactionsPage({
        searchParams: Promise.resolve({ month: "2026-11" }),
      }),
    ),
  );
  assert.match(html, /Transactions/);
  assert.match(html, /Search by merchant or category/);
  assert.match(html, /value="2026-11"/);
  assert.match(html, /Categorisation rules/);
});

test("the rules page renders the rules list and the local-storage note", async () => {
  const html = render(await RulesPage({ searchParams: Promise.resolve({}) }));
  assert.match(html, /Categorisation rules/);
  assert.match(html, /Loading rules/);
});

test("the bills page renders the calendar shell and the 30-day forecast", async () => {
  const html = render(
    await BillsPage({ searchParams: Promise.resolve({ month: "2026-11" }) }),
  );
  assert.match(html, /Next 30 days/);
  assert.match(html, /Due in the next 30 days/);
  assert.match(html, /Calendar/);
  // 2 Dec 2026 (item: skeleton loading): the plain "Loading bills…"
  // text is a table skeleton now — same loading state, shaped like
  // the list it precedes.
  assert.match(html, /Loading table/);
});

test("an invalid ?month= falls back to the current month instead of a rolled-over calendar (audit fix 8)", async () => {
  // "?month=2026-13" used to pass the YYYY-MM check, so the calendar
  // silently rolled over to January 2027.
  const month = todayIst().slice(0, 7);
  const bills = render(
    await BillsPage({ searchParams: Promise.resolve({ month: "2026-13" }) }),
  );
  assert.doesNotMatch(bills, /2026-13/);
  assert.match(bills, new RegExp(`value="${month}"`));
  const transactions = render(
    createElement(
      ToastProvider,
      null,
      await TransactionsPage({
        searchParams: Promise.resolve({ month: "2026-13" }),
      }),
    ),
  );
  assert.doesNotMatch(transactions, /2026-13/);
  assert.match(transactions, new RegExp(`value="${month}"`));
});

test("the goals page lists the stub goals with their pace", async () => {
  const html = render(await GoalsPage({ searchParams: Promise.resolve({}) }));
  assert.match(html, /Emergency fund/);
  assert.match(html, /New laptop/);
  assert.match(html, /\/goals\/goal-1/);
});

test("the goal detail page renders pace, projection and contributions", async () => {
  const html = render(
    createElement(
      AiChatProvider,
      null,
      await GoalPage({ params: Promise.resolve({ id: "goal-1" }) }),
    ),
  );
  assert.match(html, /Emergency fund/);
  assert.match(html, /Projected completion/);
  assert.match(html, /If you skip a month/);
  assert.match(html, /Loading contributions/);
});

test("the goal detail page 404s for an unknown goal", async () => {
  await assert.rejects(
    GoalPage({ params: Promise.resolve({ id: "nope" }) }),
    (error) => {
      assert.equal(error.digest, "NEXT_NOT_FOUND");
      return true;
    },
  );
});

// Rollback (30 Nov 2026): the dashboard is back to its pre-revamp
// sections. The revamp's Net worth hero, Cash flow strip and Today
// briefing must be gone; the legacy readiness card is back, and since
// Phase 1 (L5) its foundations box shows raw points, not a second
// /100 "Financial health score".
test("the dashboard renders the rolled-back pre-revamp sections, not the revamp hero/strip/briefing", async () => {
  const html = render(
    await DashboardPage({ searchParams: Promise.resolve({}) }),
  );
  for (const section of [
    // Phase 3: the hero is now "Your money" with the net-worth figure.
    "Your money",
    "Recent transactions",
    "Upcoming bills",
    // Restructure (1 Dec 2026): the ReadinessCard and the on-page Ask
    // panel are gone — §03 is the goals strip, §04 is insights.
    "Goals at a glance",
    "Account snapshot",
    "Financial insights",
  ]) {
    assert.ok(html.includes(section), `expected the page to show ${section}`);
  }
  // Phase 1: the sidebar is gone — no rail theme button — and the
  // dashboard carries the Overview landmark for the section rail.
  assert.doesNotMatch(html, /Light mode/);
  assert.match(html, /data-fv-section="Overview"/);
  for (const gone of ["Left to spend", "Biggest spend", "Hide figures"]) {
    assert.ok(!html.includes(gone), `expected the page not to show ${gone}`);
  }
});
