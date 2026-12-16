// AI companion (16 Dec 2026): the sidebar panel, the bell filter, the
// guest demo updates and the guest handling of every companion route.
// Guest figures come from the repo's own demo fixtures (lib/guest.ts),
// never invented here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
await register("./tsx-loader.mjs", import.meta.url);

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const { CompanionPanel } = await import("../components/companion-panel.tsx");
const { bellCompanionUpdates } = await import("../lib/companion.ts");
const { guestCompanionUpdates } = await import("../lib/companion-guest.ts");
const { guestBills } = await import("../lib/guest.ts");
const updatesRoute = await import("../app/api/companion/updates/route.ts");
const memoriesRoute = await import("../app/api/companion/memories/route.ts");
const messagesRoute = await import("../app/api/companion/messages/route.ts");
const chatRoute = await import("../app/api/companion/chat/route.ts");

const GUEST_COOKIE = "finverse-guest=guest-demo";
const guestRequest = (path, method = "GET") =>
  new Request(`https://app.example.com${path}`, {
    method,
    headers: {
      cookie: GUEST_COOKIE,
      origin: "https://app.example.com",
      "content-type": "application/json",
    },
    body: method === "GET" ? undefined : "{}",
  });

test("the panel renders its three tabs with Chat selected", () => {
  const html = renderToString(
    createElement(CompanionPanel, {
      guest: false,
      suggestions: ["How much did I spend on food?"],
    }),
  );
  assert.match(html, /role="tablist"/);
  for (const label of ["Chat", "Updates", "Memory"]) {
    assert.match(html, new RegExp(`role="tab"[^>]*>${label}`));
  }
  assert.match(html, /id="companion-tab-chat"[^>]*aria-selected="true"/);
  assert.match(html, /Loading your conversation/);
  assert.match(html, /id="companion-message"/);
});

test("a guest gets an honest note and a disabled chat box", () => {
  const html = renderToString(
    createElement(CompanionPanel, { guest: true, suggestions: [] }),
  );
  assert.match(html, /chat and memory need an account/);
  assert.match(html, /<textarea[^>]*disabled=""/);
});

test("the bell lists unread non-bill updates only", () => {
  const base = { body: "b", link: null, source: "template", createdAt: "" };
  const list = bellCompanionUpdates([
    { ...base, id: "1", kind: "DAILY_BRIEFING", title: "t", read: false },
    { ...base, id: "2", kind: "BILL_DUE", title: "t", read: false },
    { ...base, id: "3", kind: "GOAL_MILESTONE", title: "t", read: true },
  ]);
  assert.deepEqual(
    list.map((u) => u.id),
    ["1"],
  );
});

test("guest updates come from the demo data, as templates", () => {
  const today = new Date().toISOString().slice(0, 10);
  const { updates, unread } = guestCompanionUpdates(today);
  assert.equal(updates[0].kind, "DAILY_BRIEFING");
  assert.equal(unread, updates.length);
  assert.ok(updates.every((u) => u.source === "template"));
  // The demo electricity bill is due two days ago and unpaid.
  const electricity = guestBills().find((b) =>
    b.name.startsWith("Electricity"),
  );
  const overdue = updates.find((u) => u.id === `guest-bill-${electricity.id}`);
  assert.equal(overdue.title, `${electricity.name} is overdue`);
  assert.match(overdue.body, /was due 2 days ago/);
});

test("companion routes never reach the backend for a guest", async () => {
  process.env.GUEST_LOGIN_ENABLED = "true";
  try {
    const updates = await updatesRoute.GET(
      guestRequest("/api/companion/updates"),
    );
    assert.equal(updates.status, 200);
    assert.equal((await updates.json()).updates[0].kind, "DAILY_BRIEFING");
    const memories = await memoriesRoute.GET(
      guestRequest("/api/companion/memories"),
    );
    assert.deepEqual(await memories.json(), { memories: [] });
    const save = await memoriesRoute.POST(
      guestRequest("/api/companion/memories", "POST"),
    );
    assert.equal(save.status, 403);
    const wipe = await messagesRoute.DELETE(
      guestRequest("/api/companion/messages", "DELETE"),
    );
    assert.equal(wipe.status, 403);
    const chat = await chatRoute.POST(
      guestRequest("/api/companion/chat", "POST"),
    );
    const reply = await chat.json();
    assert.equal(reply.fallback, true);
    assert.equal(reply.answer, null);
  } finally {
    delete process.env.GUEST_LOGIN_ENABLED;
  }
});

test("the sidebar mounts the companion and the bell reads its updates", () => {
  const sidebar = readSource("components/global-ai-chat.tsx");
  assert.match(sidebar, /<CompanionPanel/);
  const shell = readSource("components/app-shell.tsx");
  assert.match(shell, /\/api\/companion\/updates/);
  assert.match(shell, /bellCompanionUpdates\(/);
  // The scheduler entry point forwards the secret header, not a cookie.
  const cron = readSource("app/api/companion/run-daily/route.ts");
  assert.match(cron, /x-companion-cron-secret/);
  assert.doesNotMatch(cron, /import \{ forwardApiRequest/);
});

test("memory deletes go to the memories route that exists", () => {
  const source = readSource("components/companion-panel.tsx");
  assert.match(
    source,
    /`\/api\/companion\/memories\/\$\{encodeURIComponent\(id\)\}`/,
  );
  assert.doesNotMatch(source, /\/api\/companion\/saved\//);
});

test("each answer joins the conversation instead of replacing the last", () => {
  const source = readSource("components/companion-panel.tsx");
  assert.doesNotMatch(source, /setLatest/);
  assert.match(source, /id: `reply-\$\{pendingId\.current\}`/);
});

test("typing and the word-by-word reveal respect reduced motion", () => {
  const source = readSource("components/companion-panel.tsx");
  const css = readSource("app/globals.css");
  // Screen readers get the whole verified answer, not the animation.
  assert.match(source, /<p className="sr-only">\{response\.answer\}<\/p>/);
  assert.match(source, /aria-hidden="true" className="mt-1 text-sm/);
  assert.match(source, /prefers-reduced-motion: reduce/);
  assert.match(source, /role="status"[\s\S]{0,120}fv-companion-rise/);
  const block = css.slice(css.indexOf("AI companion motion"));
  assert.match(
    block,
    /@media \(prefers-reduced-motion: reduce\)[\s\S]*fv-companion-dot,[\s\S]*animation: none/,
  );
});

test("a reveal never takes longer than its cap", () => {
  const source = readSource("components/companion-panel.tsx");
  assert.match(source, /const MAX_REVEAL_MS = 2400;/);
  assert.match(source, /Show the full answer/);
});

test("the top bar layers above the pill menu row so its menus show", () => {
  // Both rows use backdrop-blur, which makes each its own stacking
  // context; without explicit layers the later row (the pill menu)
  // painted over the top bar's Add, bell and profile menus.
  const shell = readSource("components/app-shell.tsx");
  const nav = readSource("components/pill-nav.tsx");
  assert.match(shell, /<header className="relative z-20 [^"]*backdrop-blur/);
  assert.match(nav, /className="fv-pill-nav relative z-10 /);
});

test("the companion orb shows mood and stays still under reduced motion", async () => {
  const { CompanionOrb } = await import("../components/companion-orb.tsx");
  const html = renderToString(
    createElement(CompanionOrb, { mood: "thinking", size: 36, alert: true }),
  );
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /data-mood="thinking"/);
  assert.match(html, /data-alert=""/);
  assert.match(html, /width:36px;height:36px/);
  const css = readSource("app/globals.css");
  const block = css.slice(css.indexOf("AI companion's living orb"));
  assert.match(
    block,
    /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.fv-orb-body,[\s\S]*animation: none/,
  );
});

test("the panel reports thinking, answering and unread to the orbs", () => {
  const source = readSource("components/companion-panel.tsx");
  assert.match(source, /setCompanionMood\("thinking"\)/);
  assert.match(source, /setCompanionMood\("speaking"\)/);
  assert.match(source, /setCompanionMood\("idle"\)/);
  assert.match(source, /setCompanionUnread\(unread\)/);
});

test("the sidebar checks the session again after login and reloads the panel", () => {
  // The sidebar lives in the root layout, so it survives the
  // client-side move from /auth/login into the app. Without a fresh
  // check it kept the logged-out state: no updates, no badge, and a
  // wrong guest flag until a full reload (16 Dec 2026).
  const source = readSource("components/global-ai-chat.tsx");
  assert.match(source, /const onAuthPage = pathname\?\.startsWith\("\/auth"\)/);
  assert.match(source, /\}, \[onAuthPage\]\);/);
  assert.match(source, /<CompanionPanel\s+key=\{sessionKey\}/);
});
