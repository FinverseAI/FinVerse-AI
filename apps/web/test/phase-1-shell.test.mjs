import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

await register("./tsx-loader.mjs", import.meta.url);

process.env.BETTER_AUTH_URL = "https://app.example.com";
process.env.BACKEND_URL = "http://localhost:3001";

const { ToastProvider, useToast } = await import("../lib/toast.tsx");
const { PreferencesProvider, usePreferences } =
  await import("../lib/density.tsx");
const { PillNav, MobileTabBar, SectionRail } =
  await import("../components/pill-nav.tsx");
const {
  ADD_ACTIONS,
  EMPTY_NAV_PREFS,
  PILL_NAV_ITEMS,
  isNavItemActive,
  orderNavItems,
  readNavPrefs,
} = await import("../lib/nav-prefs.ts");
const { CommandPalette } = await import("../components/command-palette.tsx");
const { FvDialog, FvDialogActions } =
  await import("../components/fv-dialog.tsx");
const { SyncScreen, SyncStrip } = await import("../components/sync-screen.tsx");
const { parseWorkspaceTheme } = await import("../lib/workspace-theme.ts");
const { TransactionForm } =
  await import("../app/(module-one)/dashboard/dashboard-dialog.tsx");
const { transactions } = await import("./fixtures.mjs");

const noop = () => {};

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("pill nav lists all nine destinations with Add money", () => {
  const html = render(
    createElement(PillNav, { pathname: "/dashboard", onOpenPalette: noop }),
  );
  for (const item of PILL_NAV_ITEMS) {
    assert.ok(html.includes(item.label), `pill nav shows ${item.label}`);
    assert.ok(
      html.includes(`href="${item.href}`),
      `pill nav links ${item.label} to ${item.href}`,
    );
  }
  assert.equal(PILL_NAV_ITEMS.length, 9);
  assert.match(html, /Add money/);
  // 12 Dec 2026: the Customise button/panel and the F logo link were
  // removed from the pill nav.
  assert.doesNotMatch(html, /Customise navigation/);
  assert.doesNotMatch(html, /FinVerse home/);
  // Add money is hidden on /goals only.
  const goals = render(
    createElement(PillNav, { pathname: "/goals", onOpenPalette: noop }),
  );
  assert.doesNotMatch(goals, /Add money/);
  assert.match(html, /fv-pill-nav/);
  // Shell fit (Fix 1, 1 Dec 2026): the pill's intrinsic width is ~1199px,
  // so below ~1200px it used to overflow the viewport on both edges with
  // no scrollbar to reach the cut-off destinations (fixed elements never
  // extend the document scroll area). The nav is capped at the viewport
  // width and only the destinations scroll, inside fv-pill-nav-items;
  // Add money stays pinned outside that region so its upward menu is
  // never clipped by its overflow.
  assert.match(html, /max-w-\[calc\(100vw-1rem\)\]/);
  assert.match(html, /fv-pill-nav-items[^"]*overflow-x-auto/);
  const itemsRegion = html.slice(
    html.indexOf("fv-pill-nav-items"),
    html.indexOf("Add money"),
  );
  for (const item of PILL_NAV_ITEMS) {
    assert.ok(
      itemsRegion.includes(item.label),
      `scroll region holds ${item.label}`,
    );
  }
});

test("pill nav marks the active destination for routes", () => {
  const dashboard = render(
    createElement(PillNav, { pathname: "/dashboard", onOpenPalette: noop }),
  );
  assert.match(dashboard, /aria-current="page"[^>]*>[\s\S]*?Dashboard/);
  const portfolio = render(
    createElement(PillNav, {
      pathname: "/market/portfolio",
      onOpenPalette: noop,
    }),
  );
  assert.match(portfolio, /aria-current="page"[^>]*>[\s\S]*?Portfolio/);
  assert.doesNotMatch(portfolio, /aria-current="page"[^>]*>[\s\S]*?Market/);
  const watchlist = render(
    createElement(PillNav, {
      pathname: "/market/watchlist",
      onOpenPalette: noop,
    }),
  );
  assert.match(watchlist, /aria-current="page"[^>]*>[\s\S]*?Market/);
  // Follow-up (1 Dec 2026): the "AI Chat" pill is gone — the AI
  // sidebar's only entry point is the right-edge tag — so no pill
  // is ever marked active for the #insights anchor.
  assert.doesNotMatch(dashboard, /AI Chat/);
});

test("nav active matching covers market subroutes without a pill", () => {
  const market = PILL_NAV_ITEMS.find((item) => item.id === "market");
  const portfolio = PILL_NAV_ITEMS.find((item) => item.id === "portfolio");
  assert.equal(isNavItemActive(market, "/market"), true);
  assert.equal(isNavItemActive(market, "/market/stock/RELIANCE.NS"), true);
  assert.equal(isNavItemActive(market, "/market/alerts"), true);
  assert.equal(isNavItemActive(market, "/market/portfolio"), false);
  assert.equal(isNavItemActive(market, "/market/screener"), false);
  assert.equal(isNavItemActive(portfolio, "/market/portfolio"), true);
  // The hash rule is generic, not tied to any item: an item with a
  // hash is active only when the URL hash matches it.
  assert.equal(
    isNavItemActive(
      { id: "x", label: "X", href: "/dashboard", hash: "#insights" },
      "/dashboard",
      "#insights",
    ),
    true,
  );
  assert.equal(
    isNavItemActive(
      { id: "x", label: "X", href: "/dashboard", hash: "#insights" },
      "/dashboard",
      "",
    ),
    false,
  );
});

test("nav ordering honours pinned first and hidden removed", () => {
  const ordered = orderNavItems(PILL_NAV_ITEMS, {
    pinned: ["Bills"],
    hidden: ["Goals"],
    order: [],
  });
  assert.equal(ordered[0].label, "Bills");
  assert.equal(
    ordered.some((item) => item.label === "Goals"),
    false,
  );
  assert.equal(ordered.length, 8);
  assert.deepEqual(readNavPrefs(), EMPTY_NAV_PREFS);
});

test("add actions list the five money moves", () => {
  assert.deepEqual(
    ADD_ACTIONS.map((action) => action.label),
    [
      "Add transaction",
      "Add bill",
      "Add goal",
      "Add holding",
      "Set price alert",
    ],
  );
});

test("mobile tab bar shows four tabs plus More with the active volt pill", () => {
  const html = render(
    createElement(MobileTabBar, { pathname: "/transactions" }),
  );
  for (const label of [
    "Dashboard",
    "Transactions",
    "Bills",
    "Market",
    "More",
  ]) {
    assert.ok(html.includes(label), `tab bar shows ${label}`);
  }
  assert.match(html, /aria-current="page"[^>]*>[\s\S]*?Transactions/);
  assert.match(html, /fv-mobile-nav/);
  // The active tab is a solid volt pill, not just coloured text.
  assert.match(html, /bg-fv-volt/);
});

test("section rail renders nothing on a page without landmarks", () => {
  assert.equal(render(createElement(SectionRail)), "");
});

test("command palette keeps its keyboard footer and the account-data line", () => {
  const html = render(
    createElement(CommandPalette, { open: true, onClose: noop }),
  );
  assert.match(html, /↑↓ to move · Enter to open · Esc to close/);
  // Item 6: the palette now searches the user's own account data too,
  // so the old "no data leaves this browser" line is retired — search
  // still never leaves the user's FinVerse account.
  assert.match(html, /Your data stays in your account/);
  assert.match(html, /Dashboard/);
  assert.match(html, /Add transaction/);
});

test("dialog template renders serif title, mono eyebrow, volt primary, ghost cancel", () => {
  const html = render(
    createElement(
      FvDialog,
      {
        eyebrow: "Transactions",
        title: "Add transaction",
        onClose: noop,
        footer: createElement(FvDialogActions, {
          onCancel: noop,
          primaryLabel: "Save",
          onPrimary: noop,
        }),
      },
      createElement("p", null, "Body copy"),
    ),
  );
  assert.match(html, /Transactions/);
  assert.match(html, /Add transaction/);
  assert.match(html, /font-fv-serif/);
  assert.match(html, /tracking-\[0\.18em\]/);
  assert.match(html, /Body copy/);
  assert.match(html, /Cancel/);
  assert.match(html, /Save/);
  assert.match(html, /bg-fv-volt/);
});

test("sync screen shows the 000 counter, the ₹ coin and a progress bar", () => {
  const screen = render(createElement(SyncScreen, { label: "Warming up" }));
  assert.match(screen, /Syncing 000/);
  assert.match(screen, /₹/);
  assert.match(screen, /role="progressbar"/);
  assert.match(screen, /Warming up/);
  const strip = render(
    createElement(SyncStrip, { label: "Live prices", detail: "loading…" }),
  );
  assert.match(strip, /Syncing 000/);
  assert.match(strip, /Live prices/);
  assert.match(strip, /loading…/);
});

test("default theme is light in the provider and the workspace parser", () => {
  function Probe() {
    const { theme, themePreference } = usePreferences();
    return createElement("span", null, `${theme}/${themePreference}`);
  }
  const html = render(
    createElement(PreferencesProvider, null, createElement(Probe)),
  );
  assert.match(html, /light\/light/);
  assert.equal(parseWorkspaceTheme(undefined), "light");
  assert.equal(parseWorkspaceTheme("dark"), "dark");
  assert.equal(parseWorkspaceTheme("light"), "light");
});

test("toast system covers the shell: useToast works and the form renders under it", () => {
  function Probe() {
    const { toast } = useToast();
    return createElement(
      "span",
      null,
      typeof toast === "function" ? "toast-ready" : "no-toast",
    );
  }
  const probe = render(
    createElement(ToastProvider, null, createElement(Probe)),
  );
  assert.match(probe, /toast-ready/);
  // The aria-live toast viewport is always present at the shell level.
  assert.match(probe, /aria-live="polite"/);
  // Phase 4 gap, fixed: the money-move form used to throw outside a
  // provider when rendered standalone in tests.
  const form = render(
    createElement(
      ToastProvider,
      null,
      createElement(TransactionForm, {
        initial: transactions[0],
        submitLabel: "Save transaction",
        onSubmit: async () => {},
        onClose: noop,
        onSavingChange: noop,
      }),
    ),
  );
  assert.match(form, /name="name"/);
  assert.match(form, /Save transaction/);
});
