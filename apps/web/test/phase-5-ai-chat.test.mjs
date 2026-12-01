// Phase 5 — Forest & Volt AI chat: the dashboard volt panel, the
// stock-page Ask card context, sources + disclaimer on every answer,
// and the FAQ-accordion fallback. Render tests use renderToString, so
// anything that only appears after a client fetch (a streamed answer,
// the live status check) is covered by the source-level agreement
// checks below plus the live walkthrough — never by a faked number.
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
const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const AiChat = (await import("../app/(module-one)/dashboard/ai-chat.tsx"))
  .default;
const { AiFaq, ResponseContent } =
  await import("../app/(module-one)/dashboard/ai-chat.tsx");
const Dashboard = (await import("../app/(module-one)/dashboard/dashboard.tsx"))
  .default;
const { AI_DISCLAIMER_TEXT, AI_FAQ, stockAskContext, suggestedQuestions } =
  await import("../lib/ai.ts");
const { isNavItemActive } = await import("../lib/nav-prefs.ts");

const verifiedAnswer = {
  answer: "Your portfolio is up this month.",
  claims: [
    {
      text: "Portfolio value is ₹3,28,500.",
      source: { tool: "getPortfolioSummary", values: { total: 328500 } },
    },
  ],
  refused: false,
  refusalReason: null,
  fallback: false,
  fallbackReason: null,
  metrics: null,
  model: "test-model",
  toolsUsed: ["getPortfolioSummary"],
  disclaimer: AI_DISCLAIMER_TEXT,
  verification: { status: "verified", checksPassed: 2, checksFailed: 0 },
  citations: [
    {
      text: "Portfolio value",
      source: "portfolio",
      label: "Portfolio",
      values: { total: 328500 },
      fetchedAt: "2026-11-30",
      verified: true,
    },
    {
      text: "Market move",
      source: "news",
      label: "News",
      values: {},
      fetchedAt: "2026-11-30",
      verified: false,
    },
  ],
};

test("volt panel renders with suggestion chips, an input and an Ask pill", () => {
  const html = render(createElement(AiChat));
  assert.match(html, /Ask FinVerse AI/);
  assert.match(html, /Why did I overspend on food this month\?/);
  assert.match(html, /id="ai-question"/);
  assert.match(html, />Ask</);
  assert.match(html, /AI mode/);
});

test("guest demo disables the chat and keeps the honest banner + FAQ", () => {
  const html = render(createElement(AiChat, { guest: true }));
  assert.match(html, /Guest demo: AI chat is disabled/);
  assert.match(html, /Sign in with Google to ask about your real money/);
  // The question box, every chip and the Ask pill are disabled.
  assert.match(html, /id="ai-question"[^>]*disabled/);
  assert.match(html, />Ask</);
  assert.doesNotMatch(html, /No questions yet/);
  // The FAQ accordion is the guest's fallback, not a fake answer.
  assert.match(html, /Common questions/);
  assert.match(html, /How is my readiness score calculated\?/);
});

test("an answer lists its sources with verified flags and the disclaimer", () => {
  const html = render(
    createElement(ResponseContent, { response: verifiedAnswer }),
  );
  assert.match(html, /Sources/);
  assert.match(html, /Portfolio/);
  assert.match(html, /✓ Verified against the source/);
  assert.match(html, /Unverified — check before acting/);
  // (React's SSR comment nodes split "2 checks passed" in the HTML.)
  assert.match(html, /Verified against your data/);
  assert.ok(html.includes("checks"));
  assert.ok(html.includes("passed"));
  assert.match(html, /It is not financial advice/);
  assert.match(html, /Answered by/);
});

test("an answer with no sources says it is unverified instead of looking verified", () => {
  const html = render(
    createElement(ResponseContent, {
      response: { ...verifiedAnswer, citations: [] },
    }),
  );
  assert.doesNotMatch(html, /Sources/);
  assert.match(html, /Unverified — check before acting/);
});

test("a fallback answer shows its numbers, never a fake narrative", () => {
  const html = render(
    createElement(ResponseContent, {
      response: {
        ...verifiedAnswer,
        answer: null,
        fallback: true,
        fallbackReason: "AI is unavailable right now — here are your numbers.",
        metrics: {
          getBudgetStatus: {
            available: true,
            categories: [
              {
                name: "Food & Dining",
                budgeted: 9000,
                spent: 8200,
                remaining: 800,
                overBudget: false,
              },
            ],
            totalSpent: 8200,
            totalBudgeted: 9000,
          },
        },
      },
    }),
  );
  assert.match(html, /AI is unavailable right now — here are your numbers/);
  assert.match(html, /Your budget/);
  assert.match(html, /Food &amp; Dining/);
  assert.match(html, /It is not financial advice/);
});

test("FAQ fallback answers from the product's own data, with no invented numbers", () => {
  const html = render(createElement(AiFaq));
  assert.equal(AI_FAQ.length, 5);
  for (const item of AI_FAQ) {
    assert.ok(html.includes(item.question), `expected ${item.question}`);
    // Deterministic product facts only — no ₹ figure a user could
    // mistake for their own money.
    assert.doesNotMatch(item.answer, /₹[0-9]/);
  }
  assert.match(html, /Emergency fund 25, Monthly surplus 25/);
  assert.match(html, /6 months of expenses scores full marks/);
  assert.match(html, /15 minutes behind the live market/);
});

test("the shared disclaimer is the backend's verbatim line", () => {
  assert.equal(
    AI_DISCLAIMER_TEXT,
    "FinVerse AI explains your data to support your decisions. It is not financial advice.",
  );
});

test("suggestion chips are grounded in the tools, not invented", () => {
  assert.ok(
    suggestedQuestions({ topOverspendCategory: "Food & Dining" }).includes(
      "Why did I overspend on Food & Dining this month?",
    ),
  );
  assert.ok(
    suggestedQuestions({
      symbol: "RELIANCE",
      symbolName: "Reliance Industries",
    }).includes("Why did RELIANCE move today?"),
  );
  assert.ok(suggestedQuestions({}).includes("How is my portfolio doing?"));
});

test("stock Ask card context pre-fills the chat with the page's facts", () => {
  const context = stockAskContext({
    symbol: "RELIANCE",
    name: "Reliance Industries",
    price: 1482.5,
    currency: "INR",
    changePercent: 1.23,
  });
  assert.match(context.contextLine, /RELIANCE · Reliance Industries/);
  assert.match(context.contextLine, /₹1,482\.50/);
  assert.match(context.contextLine, /\+1\.23% today/);
  assert.match(context.contextLine, /15-min delayed/);
  assert.match(context.prefill, /RELIANCE is at ₹1,482\.50/);
  assert.match(context.prefill, /Why did RELIANCE move today\?/);
  assert.ok(context.questions.includes("Why did RELIANCE move today?"));
});

test("stock Ask card context never fakes a missing price", () => {
  const context = stockAskContext({
    symbol: "RELIANCE",
    name: "Reliance Industries",
    price: null,
    currency: "INR",
    changePercent: null,
  });
  assert.match(context.contextLine, /No price today/);
  assert.doesNotMatch(context.contextLine, /₹/);
  assert.equal(context.prefill, "Why did RELIANCE move today?");
});

test("dashboard wires its real data into the Ask panel's chips", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData }),
  );
  assert.match(html, /id="ask-finverse"/);
  // One grounded chip or the generic fallback — never the old static
  // list alone: the dashboard passes its own suggestions in.
  assert.match(
    html,
    /Why did I overspend on .* this month\?|Am I on track for .*|How is my portfolio doing\?/,
  );
  assert.match(html, />Ask</);
  const dashboardSource = readSource(
    "app/(module-one)/dashboard/dashboard.tsx",
  );
  assert.ok(dashboardSource.includes("suggestions={aiSuggestions}"));
  assert.ok(dashboardSource.includes("topOverspendCategory"));
});

test("dashboard passes the server-known guest flag to the Ask panel", () => {
  const html = render(
    createElement(Dashboard, { profileData: stubProfileData, isGuest: true }),
  );
  assert.match(html, /Guest demo: AI chat is disabled/);
  assert.match(html, /Common questions/);
  // The cookie is httpOnly, so the flag must come from the server —
  // the page reads the session and passes it down as a prop.
  const pageSource = readSource("app/(module-one)/dashboard/page.tsx");
  assert.ok(pageSource.includes("getGuestSession"));
  assert.ok(pageSource.includes("isGuest={guestSession !== null}"));
});

test("market pages pass the server-known guest flag to the Ask dock (Phase 6)", () => {
  // The dock's guest banner used to read the guest cookie client-side
  // — blind for real guests, because the cookie is httpOnly — so the
  // banner never showed. Now the server flag is plumbed down, the way
  // Phase 5 did for the dashboard Ask panel, and the banner reads it.
  const dockSource = readSource("app/(module-two)/market/ai-dock.tsx");
  assert.ok(dockSource.includes("AskFinverseDock({ guest }"));
  assert.ok(dockSource.includes("const isGuest = guest ?? guestDetected"));
  assert.ok(dockSource.includes("{isGuest && ("));
  assert.ok(dockSource.includes("ai-dock-guest"));
  const shellSource = readSource("app/(module-two)/market/market-shell.tsx");
  assert.ok(shellSource.includes("isGuest?: boolean"));
  assert.ok(shellSource.includes("<AskFinverseDock guest={isGuest} />"));
  // Every route that renders the shell threads the flag through:
  // server page → client page → MarketShell → dock.
  const routes = [
    ["app/(module-two)/market/page.tsx", "app/(module-two)/market/market.tsx"],
    [
      "app/(module-two)/market/portfolio/page.tsx",
      "app/(module-two)/market/portfolio-page.tsx",
    ],
    [
      "app/(module-two)/market/watchlist/page.tsx",
      "app/(module-two)/market/watchlist-page.tsx",
    ],
    [
      "app/(module-two)/market/screener/page.tsx",
      "app/(module-two)/market/screener-page.tsx",
    ],
    [
      "app/(module-two)/market/optimizer/page.tsx",
      "app/(module-two)/market/optimizer-page.tsx",
    ],
    [
      "app/(module-two)/market/alerts/page.tsx",
      "app/(module-two)/market/alerts-page.tsx",
    ],
    [
      "app/(module-two)/market/stock/[symbol]/page.tsx",
      "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
    ],
  ];
  for (const [page, component] of routes) {
    const pageSource = readSource(page);
    assert.ok(
      pageSource.includes("getGuestSession"),
      `expected ${page} to read the guest session`,
    );
    assert.ok(
      pageSource.includes("isGuest={(await getGuestSession()) !== null}"),
      `expected ${page} to pass the guest flag`,
    );
    assert.ok(
      readSource(component).includes("isGuest={isGuest}"),
      `expected ${component} to pass the guest flag to the shell`,
    );
  }
});

test("stock page dispatches the prefill + context line to the dock", () => {
  const stockSource = readSource(
    "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
  );
  assert.ok(stockSource.includes("stockAskContext"));
  assert.ok(stockSource.includes("prefill: context.prefill"));
  assert.ok(stockSource.includes("contextLine: context.contextLine"));
  const dockSource = readSource("app/(module-two)/market/ai-dock.tsx");
  assert.ok(dockSource.includes("stockContext"));
  assert.ok(dockSource.includes("ai-dock-context"));
  assert.ok(dockSource.includes("AI_DISCLAIMER_TEXT"));
  assert.ok(dockSource.includes("ai-disclaimer"));
  // The dock streams first, then falls back to POST — unchanged.
  assert.ok(dockSource.includes("/api/ai/chat/stream"));
});

test("AI Chat landing re-asserts the hash scroll after the page streams in", () => {
  const dashboardSource = readSource(
    "app/(module-one)/dashboard/dashboard.tsx",
  );
  assert.ok(dashboardSource.includes("window.location.hash"));
  assert.ok(dashboardSource.includes("re-asserts the scroll"));
});

test("AI Chat is out of the pill nav — the edge tag is its only entry point", () => {
  // Follow-up (1 Dec 2026): the duplicate "AI Chat" pill is gone
  // from the desktop pill nav and the mobile More sheet; the AI
  // sidebar opens only from the right-edge tag. The dashboard's
  // #insights "Ask FinVerse AI" panel itself stays — only the nav
  // entry goes.
  const navSource = readSource("components/pill-nav.tsx");
  assert.doesNotMatch(navSource, /"AI Chat"/);
  assert.doesNotMatch(navSource, /id: "ai-chat"/);
  const prefsSource = readSource("lib/nav-prefs.ts");
  assert.doesNotMatch(prefsSource, /"AI Chat"/);
  assert.doesNotMatch(prefsSource, /id: "ai-chat"/);
  // No item carries the #insights hash any more.
  assert.doesNotMatch(prefsSource, /hash: "#insights"/);
  // The panel itself still exists at its anchor.
  const dashboardSource = readSource(
    "app/(module-one)/dashboard/dashboard.tsx",
  );
  assert.ok(dashboardSource.includes('id="insights"'));
  // The hash rule stays generic: an item with a hash is active
  // only when the URL hash matches it.
  assert.equal(
    isNavItemActive(
      { id: "x", label: "X", href: "/dashboard", hash: "#insights" },
      "/dashboard",
      "#insights",
    ),
    true,
  );
});

test("Ask dock button clears the desktop pill nav instead of covering it (Phase 6)", () => {
  const css = readSource("app/(module-two)/market/market.css");
  // The desktop pill nav is bottom-10 (~40px) and ~46px tall, so its
  // top edge is ~86px from the viewport bottom. At bottom 3rem the
  // Ask button sat in the nav's band and covered its "+ Add money"
  // end at 1440px (measured 107x38px overlap). 6rem clears the nav
  // by 10px; the open panel sits 10px above the button so the Close
  // toggle stays visible below it.
  const button = css.match(/\.ai-dock-button \{[^}]*bottom: ([\d.]+)rem/);
  assert.ok(button, "expected an .ai-dock-button bottom rule");
  assert.ok(
    Number(button[1]) * 16 >= 96,
    `expected the dock button at >=96px from the bottom, got ${button[1]}rem`,
  );
  const panel = css.match(/\.ai-dock \{[^}]*bottom: ([\d.]+)rem/);
  assert.ok(panel, "expected an .ai-dock bottom rule");
  assert.ok(
    Number(panel[1]) * 16 >= Number(button[1]) * 16 + 42 + 10,
    "expected the open panel to clear the button's top edge by 10px",
  );
});
