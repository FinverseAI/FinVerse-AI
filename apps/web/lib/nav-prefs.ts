"use client";

/**
 * Phase 1 — Forest & Volt shell: the navigation model shared by the
 * floating pill nav and the legacy sidebar (navigation.tsx). One
 * localStorage key (`finverse-sidebar-prefs`, kept so existing pin /
 * hide choices carry over), one ordering rule: pinned first, then the
 * saved order, hidden items removed. The pill nav's "Customise" mode
 * is the new home for the pin / move / hide controls; the sidebar
 * keeps working off the same prefs until it is deleted.
 */
import { useEffect, useState } from "react";
import type { IconName } from "../app/(module-one)/dashboard/ui";
import type { Bill } from "../app/(module-one)/dashboard/upcoming-bills";

export type PillNavItem = {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  /** Hash anchor the item points at, if any — the item is active
    only when the URL hash matches it. */
  hash?: string;
};

/** The nine pill-nav destinations (plan v1.0 §4). */
export const PILL_NAV_ITEMS: readonly PillNavItem[] = [
  { id: "dashboard", label: "Dashboard", href: "/dashboard", icon: "grid" },
  {
    id: "transactions",
    label: "Transactions",
    href: "/transactions",
    icon: "card",
  },
  { id: "bills", label: "Bills", href: "/bills", icon: "calendar" },
  { id: "goals", label: "Goals", href: "/goals", icon: "pig" },
  { id: "market", label: "Market", href: "/market", icon: "chart" },
  {
    id: "portfolio",
    label: "Portfolio",
    href: "/market/portfolio",
    icon: "pie",
  },
  {
    id: "screener",
    label: "Screener",
    href: "/market/screener",
    icon: "filter",
  },
  {
    id: "readiness",
    label: "Readiness",
    href: "/readiness",
    icon: "target",
  },
  { id: "planning", label: "Planning", href: "/planning", icon: "wallet" },
];

/** The "+ Add" / "Add money" actions — one list for the header and the pill. */
export const ADD_ACTIONS: readonly { label: string; href: string }[] = [
  // Phase 3 — Add-money deep links: each action opens its form, not
  // just its page. The dashboard reads ?dialog=…, bills ?add=bill,
  // goals ?add=goal; the header Add menu and the pill nav share this
  // list, so both deep-link the same way.
  { label: "Add transaction", href: "/dashboard?dialog=transaction" },
  { label: "Add bill", href: "/bills?add=bill" },
  { label: "Add goal", href: "/goals?add=goal" },
  { label: "Add holding", href: "/market/portfolio" },
  { label: "Set price alert", href: "/market/watchlist" },
];

/** Which pill item is active for a route (+ hash for items that point at an anchor). */
export function isNavItemActive(
  item: PillNavItem,
  pathname: string,
  hash = "",
): boolean {
  // An item with a hash is active only when the URL hash matches —
  // the rule is generic, not tied to any one item. (The AI Chat
  // item used to be the only hash item; it left the nav in the
  // 1 Dec 2026 follow-up — the AI sidebar's only entry point is
  // the right-edge tag now.)
  if (item.hash) {
    return pathname === item.href && hash === item.hash;
  }
  if (item.id === "market") {
    // Market owns the market routes that have no pill of their own
    // (watchlist, optimizer, alerts, stock pages).
    return (
      pathname === "/market" ||
      (pathname.startsWith("/market/") &&
        !pathname.startsWith("/market/portfolio") &&
        !pathname.startsWith("/market/screener"))
    );
  }
  if (item.id === "dashboard") return pathname === "/dashboard";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export const NAV_PREFS_KEY = "finverse-sidebar-prefs";

/**
 * Fix 7 — the routes that render the app shell. The root layout's
 * AppShell returns null everywhere else — landing, auth — so those
 * pages show no header, pill nav or tab bar (the AI sidebar's
 * right-edge tag still renders there, from GlobalAiChat).
 */
export const APP_ROUTES = [
  "/dashboard",
  "/transactions",
  "/bills",
  "/goals",
  "/readiness",
  "/planning",
  "/market",
  "/settings",
  "/onboarding",
];

export function isAppRoute(pathname: string): boolean {
  return APP_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

export type NavPrefs = {
  pinned: string[];
  hidden: string[];
  order: string[];
};

export const EMPTY_NAV_PREFS: NavPrefs = {
  pinned: [],
  hidden: [],
  order: [],
};

export function readNavPrefs(): NavPrefs {
  try {
    if (typeof window === "undefined") return { ...EMPTY_NAV_PREFS };
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(NAV_PREFS_KEY) ?? "{}",
    );
    if (parsed && typeof parsed === "object") {
      const { pinned, hidden, order } = parsed as Partial<NavPrefs>;
      return {
        pinned: Array.isArray(pinned)
          ? pinned.filter((x) => typeof x === "string")
          : [],
        hidden: Array.isArray(hidden)
          ? hidden.filter((x) => typeof x === "string")
          : [],
        order: Array.isArray(order)
          ? order.filter((x) => typeof x === "string")
          : [],
      };
    }
  } catch {
    // Corrupt prefs: start from defaults.
  }
  return { ...EMPTY_NAV_PREFS };
}

export function writeNavPrefs(next: NavPrefs) {
  try {
    window.localStorage.setItem(NAV_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal.
  }
}

/** Pure ordering: pinned first, then the saved order, hidden removed. */
export function orderNavItems<T extends { label: string }>(
  items: readonly T[],
  prefs: NavPrefs,
): T[] {
  const visible = items.filter((item) => !prefs.hidden.includes(item.label));
  return [...visible].sort((a, b) => {
    const aPinned = prefs.pinned.includes(a.label);
    const bPinned = prefs.pinned.includes(b.label);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    const aOrder = prefs.order.indexOf(a.label);
    const bOrder = prefs.order.indexOf(b.label);
    if (aOrder !== -1 && bOrder !== -1) return aOrder - bOrder;
    if (aOrder !== -1) return -1;
    if (bOrder !== -1) return 1;
    return 0;
  });
}

/** Bills overdue badge, shared by the pill nav, the tab bar and the rail. */
export function useOverdueBills(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    fetch("/api/bills", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .then((bills: Bill[]) => {
        const today = new Date().toISOString().slice(0, 10);
        setCount(
          bills.filter(
            (bill) =>
              bill.dueDate < today && (bill.paidTotal ?? 0) < bill.amount,
          ).length,
        );
      })
      .catch(() => {
        // Badge is a nicety; a failed fetch hides it instead of erroring.
      });
  }, []);
  return count;
}
