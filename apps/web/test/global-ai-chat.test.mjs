// Fix 7 — the global AI chat sidebar + right-edge tag: route
// context, the dashboard/readiness figure context, the server-known
// guest flag, and the edge tag + sidebar rendering. Render tests
// use renderToString, so anything that only appears after a client
// fetch (the guest flag, a streamed answer) is covered by the route
// test below plus the live walkthrough — never by a faked number.
// The amounts below are the repo's own guest-demo fixtures
// (lib/guest.ts: savings ₹1,50,000, holdings ₹1,39,194.50, debt ₹0,
// net worth ₹2,89,194.50), not invented figures.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
await register("./tsx-loader.mjs", import.meta.url);

const render = (element) => renderToString(element);
const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const {
  asAskContextDetail,
  dashboardAskContext,
  pageAiContext,
  readinessAskContext,
} = await import("../lib/ai.ts");
const { GET: guestFlagGet } = await import("../app/api/auth/guest/route.ts");
const { AiChatProvider, AiChatEdgeTag, GlobalAiChat } =
  await import("../components/global-ai-chat.tsx");

const GUEST_COOKIE = "finverse-guest=guest-demo";

function setGate(on) {
  if (on) process.env.GUEST_LOGIN_ENABLED = "true";
  else delete process.env.GUEST_LOGIN_ENABLED;
}

test("pageAiContext names each route and grounds its questions", () => {
  assert.deepEqual(pageAiContext("/"), {
    pageName: "Home",
    questions: [
      "What can I ask FinVerse AI?",
      "How is my readiness score calculated?",
    ],
  });
  assert.equal(pageAiContext("/dashboard").pageName, "Dashboard");
  assert.equal(pageAiContext("/transactions").pageName, "Transactions");
  assert.deepEqual(pageAiContext("/transactions").questions, [
    "Where did my money go this month?",
    "How much did I spend on food?",
  ]);
  assert.equal(pageAiContext("/readiness").pageName, "Readiness");
  assert.deepEqual(pageAiContext("/readiness").questions, [
    "Explain my readiness score.",
  ]);
  // A stock page names its symbol in the route itself.
  const stock = pageAiContext("/market/stock/RELIANCE.NS");
  assert.equal(stock.pageName, "RELIANCE.NS");
  assert.ok(stock.questions[0].includes("RELIANCE.NS"));
  // usePathname() returns the raw path, so an encoded index/commodity
  // symbol must decode before it becomes the dock's page name and its
  // question chips — never "%5E..." (stock-page params bug, 5 Dec 2026).
  const index = pageAiContext("/market/stock/%5ENSMIDCP");
  assert.equal(index.pageName, "^NSMIDCP");
  assert.ok(index.questions[0].includes("^NSMIDCP"));
  assert.ok(!index.questions[0].includes("%5E"));
  assert.equal(pageAiContext("/market/stock/GC%3DF").pageName, "GC=F");
  assert.equal(pageAiContext("/market/stock/%5Ensmidcp").pageName, "^NSMIDCP");
  // An unknown route falls back to the generic questions, never a
  // made-up page.
  const unknown = pageAiContext("/no-such-page");
  assert.equal(unknown.pageName, "FinVerse");
  assert.deepEqual(unknown.questions, [
    "How is my portfolio doing?",
    "What should I watch in the market today?",
  ]);
  assert.equal(pageAiContext(null).pageName, "FinVerse");
});

test("dashboardAskContext carries the hero's exact derivation", () => {
  // The guest demo's own figures: savings + holdings − debt.
  const context = dashboardAskContext({
    netWorth: 289194.5,
    savings: 150000,
    holdingsValue: 139194.5,
    debt: 0,
    questions: ["Why did I overspend on food this month?"],
  });
  // Two decimals, like the hero — never the rounded ₹2,89,195.
  assert.equal(
    context.contextLine,
    "Dashboard · Net worth ₹2,89,194.50 " +
      "(Savings ₹1,50,000.00 + Holdings ₹1,39,194.50 − Debt ₹0.00)",
  );
  assert.equal(
    context.prefill,
    "My net worth is ₹2,89,194.50 " +
      "(Savings ₹1,50,000.00 + Holdings ₹1,39,194.50 − Debt ₹0.00). " +
      "Why did I overspend on food this month?",
  );
  assert.deepEqual(context.questions, [
    "Why did I overspend on food this month?",
  ]);
});

test("readinessAskContext carries the page's own score and band", () => {
  const context = readinessAskContext({ score: 84, band: "Ready" });
  assert.equal(context.contextLine, "Readiness · Score 84/100 (Ready)");
  assert.equal(
    context.prefill,
    "My readiness score is 84 out of 100 (Ready). " +
      "Explain my readiness score.",
  );
  assert.deepEqual(context.questions, ["Explain my readiness score."]);
});

test("asAskContextDetail accepts the dispatch shape and rejects junk", () => {
  const detail = {
    questions: ["Why did RELIANCE.NS move today?"],
    prefill: "RELIANCE.NS is at ₹1,542.30. Why did it move today?",
    contextLine: "RELIANCE.NS · ₹1,542.30",
  };
  assert.deepEqual(asAskContextDetail(detail), detail);
  assert.deepEqual(asAskContextDetail({ questions: ["Explain my score."] }), {
    questions: ["Explain my score."],
  });
  assert.equal(asAskContextDetail(null), null);
  assert.equal(asAskContextDetail({ questions: "not a list" }), null);
  assert.equal(asAskContextDetail({ prefill: 42 }), null);
});

test("GET /api/auth/guest answers the server-known guest flag", async () => {
  const guestRequest = (cookie) =>
    new Request("https://app.example.com/api/auth/guest", {
      headers: cookie ? { cookie } : {},
    });
  setGate(false);
  assert.deepEqual(
    await (await guestFlagGet(guestRequest(GUEST_COOKIE))).json(),
    {
      guest: false,
    },
  );
  setGate(true);
  assert.deepEqual(await (await guestFlagGet(guestRequest())).json(), {
    guest: false,
  });
  assert.deepEqual(
    await (await guestFlagGet(guestRequest(GUEST_COOKIE))).json(),
    { guest: true },
  );
  setGate(false);
});

test("the edge tag renders volt, flashy, collapsed, on every page", () => {
  // Follow-up (1 Dec 2026): the FAB and the header bulb are gone —
  // the right-edge tag is the sidebar's only entry point, rendered
  // by GlobalAiChat on every route.
  const html = render(
    createElement(AiChatProvider, null, createElement(AiChatEdgeTag)),
  );
  // Icon-only circular button (9 Dec 2026): no visible text, the
  // aria-label keeps the name for voice control / screen readers.
  assert.match(html, /aria-label="Ask FinVerse Agent"/);
  assert.doesNotMatch(html, /fv-ai-edge-text/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-controls="global-ai-chat"/);
  assert.match(html, /fv-ai-edge-tag/);
  // 16 Dec 2026: the bulb, ring and dot became the companion's
  // living orb: drifting colour blobs, orbit dots for "thinking", a
  // touch ripple and a ping for news. Still under reduced motion.
  assert.match(html, /fv-ai-edge-tag-orb/);
  assert.match(html, /class="fv-orb /);
  assert.match(html, /data-mood="idle"/);
  assert.match(html, /fv-orb-blob-a/);
  assert.match(html, /fv-orb-orbit/);
  assert.match(html, /fv-orb-ripple/);
  assert.doesNotMatch(html, /fv-ai-edge-ring/);
  assert.doesNotMatch(html, /fv-ai-fab/);
});

test("the sidebar renders closed with the route context and no guest guess", () => {
  // The stubbed usePathname is "/" (landing), and the sidebar
  // shows the landing's page context. The edge tag renders with
  // the sidebar on every route now — it is the only entry point,
  // so it is present even here, where the old floating FAB used
  // to stay hidden.
  const html = render(
    createElement(AiChatProvider, null, createElement(GlobalAiChat)),
  );
  assert.match(html, /id="global-ai-chat"/);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-label="Ask FinVerse AI"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /fv-ai-sidebar-open/);
  assert.match(html, /On this page: Home/);
  assert.match(html, /Close Ask FinVerse AI/);
  assert.match(html, /fv-ai-edge-tag/);
  assert.match(html, /Ask FinVerse Agent/);
  assert.doesNotMatch(html, /fv-ai-fab/);
  // The guest flag has not resolved in SSR: the chat stays unmounted
  // behind the checking note instead of enabling on a guess.
  assert.match(html, /Checking your session/);
  assert.doesNotMatch(html, /id="ai-question"/);
});

test("the sidebar renders open from the provider, expanded and labelled", () => {
  const html = render(
    createElement(
      AiChatProvider,
      { initialOpen: true },
      createElement(GlobalAiChat),
    ),
  );
  assert.match(html, /fv-ai-sidebar-open/);
  assert.match(html, /aria-hidden="false"/);
  assert.match(html, /Close Ask FinVerse AI/);
});

test("the edge tag, layout and styles are wired — no header bulb, no FAB", () => {
  // Follow-up (1 Dec 2026): the top bar and the landing header
  // carry no AI button any more (bell, + Add and avatar stay);
  // the edge tag is the sidebar's only entry point.
  const shell = readSource("components/app-shell.tsx");
  assert.doesNotMatch(shell, /AiChatFabButton/);
  assert.doesNotMatch(shell, /AiChatEdgeTag/);
  const landing = readSource("app/(module-one)/landing-page.tsx");
  assert.doesNotMatch(landing, /AiChatFabButton/);
  assert.doesNotMatch(landing, /AiChatEdgeTag/);
  const layout = readSource("app/layout.tsx");
  assert.match(layout, /<AiChatProvider>/);
  assert.match(layout, /<GlobalAiChat \/>/);
  const sidebar = readSource("components/global-ai-chat.tsx");
  assert.match(sidebar, /<AiChatEdgeTag \/>/);
  assert.doesNotMatch(sidebar, /AiChatFabButton/);
  assert.doesNotMatch(sidebar, /showFixedFab/);
  const css = readSource("app/globals.css");
  // The flashy parts: glow + pulsing ring + shimmer sweep +
  // pulsing dot. No FAB styles remain anywhere.
  assert.match(css, /\.fv-ai-edge-tag \{/);
  assert.match(css, /@keyframes fv-ai-edge-ping/);
  assert.match(css, /@keyframes fv-ai-edge-shimmer/);
  assert.match(css, /@keyframes fv-ai-edge-dot/);
  // Circular button near the bottom-right, no vertical text.
  assert.match(css, /\.fv-ai-edge-tag \{[^}]*border-radius:\s*999px/s);
  assert.match(css, /\.fv-ai-edge-tag \{[^}]*bottom:\s*1\.25rem/s);
  assert.doesNotMatch(css, /fv-ai-edge-text/);
  assert.doesNotMatch(css, /fv-ai-fab/);
  assert.match(css, /\.fv-ai-sidebar-open/);
  // The ring, dot and shimmer go static under reduced motion.
  assert.match(css, /prefers-reduced-motion: reduce/);
  // Mobile: the button sits above the tab bar and the sidebar
  // still ends above it too.
  assert.match(css, /bottom: 4\.75rem/);
});

test("the dashboard and readiness pages dispatch their figures", () => {
  const dashboard = readSource("app/(module-one)/dashboard/dashboard.tsx");
  assert.match(dashboard, /dashboardAskContext\(/);
  assert.match(dashboard, /new CustomEvent\("finverse:ask-context"/);
  const readiness = readSource("app/readiness/readiness-view.tsx");
  assert.match(readiness, /readinessAskContext\(/);
  assert.match(readiness, /new CustomEvent\("finverse:ask-context"/);
});

test("the chat's prefill only fills an untouched input", () => {
  const chat = readSource("app/(module-one)/dashboard/ai-chat.tsx");
  assert.match(chat, /prefill\?: string/);
  assert.match(chat, /appliedPrefillRef/);
  assert.match(chat, /current === "" \? prefill : current/);
  // The dashboard card does not pass a prefill, so its behaviour is
  // unchanged; the sidebar is the only prefill caller.
  const dashboard = readSource("app/(module-one)/dashboard/dashboard.tsx");
  assert.doesNotMatch(dashboard, /prefill=/);
  const sidebar = readSource("components/global-ai-chat.tsx");
  assert.match(sidebar, /prefill=\{prefill\}/);
});
