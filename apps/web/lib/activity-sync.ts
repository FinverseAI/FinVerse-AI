/**
 * Realtime sync without SSE/WebSockets (neither runs on Netlify
 * functions). Two mechanisms, both on the codebase's existing
 * fetch + revision-counter pattern — no new state library:
 *
 * 1. Invalidation: after a mutation succeeds, the mutating component
 *    calls `notifyChanged(keys)`. Every mounted data hook subscribed
 *    to one of those keys refetches (its `refresh`, a revision bump),
 *    so the same screen updates without a page refresh.
 * 2. Polling: `useSyncedRefresh` refetches every 30 seconds while the
 *    tab is visible, and refetches immediately when a hidden tab
 *    becomes visible again. Nothing polls while hidden.
 *
 * Keys name the data, not the screen: a holding change is
 * "holdings" + "portfolio" (the summary derives from holdings) and
 * also "market" (overview quotes feed the same page). "Payment" here
 * means a recorded transaction, a recorded bill payment, or a goal
 * contribution — no real money moves, and no recorded expense is ever
 * presented as a settled payment.
 *
 * Wiring map (for screens this file does not itself touch):
 * - /api/transactions -> ["transactions", "dashboard", "readiness"]
 * - /api/bills, /api/bills/:id/payments -> ["bills", "dashboard", "readiness"]
 * - /api/goals, /api/goals/:id/contributions -> ["goals", "dashboard"]
 * - /api/debts, /api/debts/:id/payments -> ["debts", "dashboard"]
 * - /api/readiness -> ["readiness", "dashboard"]
 * - /api/holdings -> ["holdings", "portfolio", "market"]
 * - /api/watchlist, /api/market/alerts -> ["watchlist", "market"]
 * - /api/market/*, /api/portfolio/summary, /api/rag/screen ->
 *   ["market"] / ["portfolio"] as the hook already subscribes.
 * The dashboard owner wires useActivity/dashboard.tsx to this hub;
 * the market hooks in this lane are wired already. Dashboard wiring
 * (2026-11-30): useActivity takes the keys per list, the dashboard
 * and readiness card subscribe via useSyncedRefresh.
 */

import { useEffect, useRef } from "react";

export type SyncKey =
  | "dashboard"
  | "transactions"
  | "goals"
  | "bills"
  | "debts"
  | "readiness"
  | "market"
  | "holdings"
  | "watchlist"
  | "portfolio";

/** Refetch while the tab is visible: every 30 seconds. */
export const SYNC_POLL_MS = 30_000;

const SYNC_EVENT = "finverse:changed";

/** Broadcast that the named data changed. No-op during server render. */
export function notifyChanged(keys: SyncKey[]): void {
  if (typeof window === "undefined" || keys.length === 0) return;
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys } }));
}

/**
 * Subscribe `refresh` to invalidation for `keys`, and poll it every
 * 30 seconds while the tab is visible. A hidden tab does not poll;
 * becoming visible refetches once immediately. `refresh` is read
 * through a ref, so callers can pass an inline callback without
 * resubscribing every render.
 */
export function useSyncedRefresh(keys: SyncKey[], refresh: () => void): void {
  // `refresh` and `keys` are read through refs, keyed on the joined key
  // list, so callers can pass fresh array literals / inline callbacks
  // without re-mounting the subscription and restarting the 30s timer
  // on every render (a frequently re-rendering screen would otherwise
  // never reach a poll tick).
  const refreshRef = useRef(refresh);
  const keysRef = useRef(keys);
  useEffect(() => {
    refreshRef.current = refresh;
  });
  useEffect(() => {
    keysRef.current = keys;
  }, [keys]);
  useEffect(() => {
    refreshRef.current = refresh;
  });
  useEffect(() => {
    keysRef.current = keys;
  }, [keys]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    function onChanged(event: Event) {
      const changed = (event as CustomEvent<{ keys?: SyncKey[] }>).detail?.keys;
      if (changed?.some((key) => keysRef.current.includes(key))) {
        refreshRef.current();
      }
    }
    function onVisibility() {
      if (!document.hidden) refreshRef.current();
    }
    function poll() {
      if (!document.hidden) refreshRef.current();
    }
    window.addEventListener(SYNC_EVENT, onChanged);
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(poll, SYNC_POLL_MS);
    return () => {
      window.removeEventListener(SYNC_EVENT, onChanged);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
    // Intentionally subscribed once: `keys` / `refresh` are read through
    // refs above. Depending on the `keys` array itself would re-mount
    // this subscription (and restart the 30s timer) on every render,
    // because callers pass fresh array literals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
