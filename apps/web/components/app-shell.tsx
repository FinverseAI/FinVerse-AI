"use client";

/**
 * App shell (revamp items 18, 21, 22, 24, 93): top bar on every app
 * page, app status bar (desktop), mobile bottom nav, global Add menu,
 * notifications panel, and the keyboard shortcuts that drive the
 * command palette. Rendered from the root layout on app routes only —
 * never on the landing page or auth pages.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authClient } from "../auth/client";
import { DensityToggle, usePreferences } from "../lib/density";
import { useKeyboardShortcuts, SHORTCUTS } from "../lib/keyboard";
import { useToast } from "../lib/toast";
import {
  billNotifications,
  priceAlertNotifications,
  type DashboardNotification,
  type FiredAlertForNotification,
} from "../lib/notifications";
import { formatINR } from "../lib/money";
import { todayIst } from "../lib/market";
import { Icon } from "../app/(module-one)/dashboard/ui";
import { CommandPalette } from "./command-palette";
import { GuestBanner } from "./guest";
import type { Bill } from "../app/(module-one)/dashboard/upcoming-bills";

const APP_ROUTES = ["/dashboard", "/market", "/settings", "/onboarding"];

function isAppRoute(pathname: string): boolean {
  return APP_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/** NSE hours, Mon–Fri 9:15–15:30 IST. Holidays are not modelled here. */
export function marketStatus(now = new Date()): {
  open: boolean;
  label: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const weekday = get("weekday");
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  const tradingDay = !["Sat", "Sun"].includes(weekday);
  if (tradingDay && minutes >= 9 * 60 + 15 && minutes < 15 * 60 + 30) {
    return { open: true, label: "Market open · closes 3:30 PM IST" };
  }
  if (tradingDay && minutes < 9 * 60 + 15) {
    return { open: false, label: "Market closed · opens 9:15 AM IST today" };
  }
  const nextDay =
    weekday === "Fri" ? "Mon" : weekday === "Sat" ? "Mon" : "tomorrow";
  return {
    open: false,
    label: `Market closed · opens ${nextDay} 9:15 AM IST`,
  };
}

function useIstClock(clock: "12h" | "24h"): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: clock === "12h",
  }).format(now);
}

function AddMenu({ onOpenPalette }: { onOpenPalette: () => void }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const actions = [
    { label: "Add transaction", href: "/dashboard" },
    { label: "Add bill", href: "/dashboard#bills-and-transactions" },
    { label: "Add goal", href: "/dashboard#planning" },
    { label: "Add holding", href: "/market/portfolio" },
    { label: "Set price alert", href: "/market/watchlist" },
  ];
  return (
    <div className="relative" ref={menu}>
      <button
        type="button"
        aria-label="Add"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
        className="dash-primary !min-h-9 gap-1 px-3"
      >
        <Icon name="plus" className="size-3.5" /> Add
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-dash-border bg-dash-surface p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.35)]"
        >
          {actions.map((action) => (
            <a
              key={action.label}
              role="menuitem"
              href={action.href}
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-dash-raised"
            >
              <Icon name="plus" className="size-3.5 text-dash-muted" />
              {action.label}
            </a>
          ))}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenPalette();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-dash-muted hover:bg-dash-raised hover:text-dash-text"
          >
            <Icon name="search" className="size-3.5" />
            All actions… (⌘K)
          </button>
        </div>
      )}
    </div>
  );
}

function NotificationsPanel() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<DashboardNotification[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  const panel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const [billsResponse, alertsResponse] = await Promise.all([
        fetch("/api/bills", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/market/alerts", {
          credentials: "same-origin",
          cache: "no-store",
        }),
      ]);
      const bills: Bill[] = billsResponse.ok
        ? ((await billsResponse.json()) as Bill[])
        : [];
      const alertsData: unknown = alertsResponse.ok
        ? await alertsResponse.json()
        : null;
      const fired: FiredAlertForNotification[] = Array.isArray(
        (alertsData as { fired?: unknown })?.fired,
      )
        ? (alertsData as { fired: FiredAlertForNotification[] }).fired
        : Array.isArray(alertsData)
          ? (alertsData as FiredAlertForNotification[])
          : [];
      setItems([
        ...billNotifications(bills, todayIst()),
        ...priceAlertNotifications(fired),
      ]);
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  const count = items.length;
  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        aria-label={
          count > 0
            ? `Notifications, ${count} need${count === 1 ? "s" : ""} attention`
            : "Notifications"
        }
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
          if (!open) void load();
        }}
        className="dash-icon-button relative"
      >
        <Icon name="bell" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-dash-accent px-1 text-xs font-semibold text-dash-bg"
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-dash-border bg-dash-surface p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.35)]">
          <p className="px-3 py-2 text-sm font-semibold">Notifications</p>
          {state === "loading" && (
            <p className="px-3 py-4 text-sm text-dash-muted">Loading…</p>
          )}
          {state === "error" && (
            <div className="px-3 py-4">
              <p className="text-sm">
                Couldn&apos;t load notifications — the service didn&apos;t
                respond.
              </p>
              <button
                type="button"
                onClick={() => void load()}
                className="dash-small-button mt-3"
              >
                Retry
              </button>
            </div>
          )}
          {state === "ready" && items.length === 0 && (
            <p className="px-3 py-4 text-sm text-dash-muted">
              Nothing needs you right now — no bills due soon and no alerts
              fired.
            </p>
          )}
          {state === "ready" &&
            items.map((item, index) => (
              <div
                key={index}
                className="rounded-lg px-3 py-2 text-sm hover:bg-dash-raised"
              >
                {item.source === "bill" && (
                  <p>
                    <span className="font-medium">{item.billName}</span> —{" "}
                    {formatINR(item.amountDue)} due{" "}
                    {item.kind === "overdue"
                      ? `${-item.daysUntilDue} day${item.daysUntilDue === -1 ? "" : "s"} overdue`
                      : item.kind === "due-today"
                        ? "today"
                        : `in ${item.daysUntilDue} days`}
                  </p>
                )}
                {item.source === "price-alert" && (
                  <p>
                    <span className="font-medium">{item.symbol}</span> crossed{" "}
                    {formatINR(item.alertPrice)} ({item.alertDirection}).
                  </p>
                )}
                {item.source === "budget" && (
                  <p>
                    <span className="font-medium">{item.category}</span> is at{" "}
                    {formatINR(item.spent)} of {formatINR(item.limit)}.
                  </p>
                )}
              </div>
            ))}
          <p className="border-t border-dash-border px-3 pt-2 pb-1 text-xs text-dash-muted">
            Alerts and bill reminders only — no stored feed yet; a backend
            notification feed is planned.
          </p>
        </div>
      )}
    </div>
  );
}

function AvatarMenu() {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  async function signOut() {
    setSigningOut(true);
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error(error.message ?? "Unable to log out.");
      fetch("/api/auth/guest", { method: "DELETE" }).catch(() => {});
      router.replace("/");
      router.refresh();
    } catch {
      toast({
        message: "Couldn't log out — check your connection and retry.",
        tone: "error",
      });
      setSigningOut(false);
    }
  }

  return (
    <div className="relative" ref={menu}>
      <button
        type="button"
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid size-9 place-items-center rounded-full border border-dash-border bg-dash-raised text-xs font-semibold"
      >
        <Icon name="user" className="size-4" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-48 rounded-xl border border-dash-border bg-dash-surface p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.35)]">
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm hover:bg-dash-raised"
          >
            Profile
          </Link>
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm hover:bg-dash-raised"
          >
            Settings
          </Link>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void signOut()}
            className="block w-full rounded-lg px-3 py-2 text-left text-sm text-dash-muted hover:bg-dash-raised hover:text-dash-text"
          >
            {signingOut ? "Logging out…" : "Log out"}
          </button>
        </div>
      )}
    </div>
  );
}

export function TopBar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const { theme, toggleTheme, clock } = usePreferences();
  const time = useIstClock(clock);
  const status = useMemo(() => marketStatus(), []);
  const [freshness, setFreshness] = useState<string>("Yahoo · 15-min delayed");
  const [online, setOnline] = useState(
    () => typeof window === "undefined" || navigator.onLine,
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/market/overview", {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => {
        if (cancelled || !data) return;
        const fetchedAt = (data as { indices?: { fetchedAt?: string }[] })
          .indices?.[0]?.fetchedAt;
        if (fetchedAt) {
          const stamp = new Intl.DateTimeFormat("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "numeric",
            minute: "2-digit",
          }).format(new Date(fetchedAt));
          setFreshness(`Updated ${stamp} IST · Yahoo · 15-min delayed`);
        }
      })
      .catch(() => {
        // Keep the default freshness note; the market pages show the error.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-dash-border bg-dash-bg/95 backdrop-blur">
      <div className="flex min-h-14 flex-wrap items-center gap-2 px-3 py-2 md:px-4">
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Search pages and stocks"
          className="surface-inset flex h-9 min-w-40 flex-1 items-center gap-2 border border-dash-border px-3 text-sm text-dash-muted hover:text-dash-text sm:max-w-sm"
        >
          <Icon name="search" className="size-4 shrink-0" />
          <span className="flex-1 truncate text-left">
            Search pages and stocks…
          </span>
          <kbd className="hidden rounded border border-dash-border px-1.5 py-0.5 text-xs sm:block">
            ⌘K
          </kbd>
        </button>
        <span
          title="NSE hours, excluding holidays"
          className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium md:inline-flex ${
            status.open
              ? "border-dash-green/40 text-dash-green"
              : "border-dash-border text-dash-muted"
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${
              status.open ? "bg-dash-green" : "bg-dash-muted"
            }`}
          />
          {status.label}
        </span>
        <span
          className="hidden text-xs text-dash-muted lg:inline"
          aria-label={`Current time in India, ${time}`}
        >
          {time} IST
        </span>
        <span className="fv-freshness hidden xl:inline">{freshness}</span>
        {!online && (
          <span className="fv-stale-badge" role="status">
            Offline — showing last loaded data
          </span>
        )}
        <span className="ms-auto flex items-center gap-2">
          <span className="hidden sm:block">
            <DensityToggle />
          </span>
          <button
            type="button"
            aria-label={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
            }
            onClick={toggleTheme}
            className="dash-icon-button"
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
          <NotificationsPanel />
          <AddMenu onOpenPalette={onOpenPalette} />
          <AvatarMenu />
        </span>
      </div>
    </header>
  );
}

export function StatusBar() {
  const status = useMemo(() => marketStatus(), []);
  const [online, setOnline] = useState(
    () => typeof window === "undefined" || navigator.onLine,
  );
  const [sync, setSync] = useState<string>("");
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const tick = () =>
      setSync(
        new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
        }).format(new Date()),
      );
    tick();
    const timer = setInterval(tick, 30_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      clearInterval(timer);
    };
  }, []);
  return (
    <footer
      aria-label="App status"
      className="fv-status-bar fixed inset-x-0 bottom-0 z-40 hidden h-8 items-center gap-4 border-t border-dash-border bg-dash-sidebar px-4 text-xs text-dash-muted md:flex"
    >
      <span>{status.open ? "● Market open" : "○ Market closed"}</span>
      <span>Last sync {sync || "—"} IST</span>
      <span>Yahoo · 15-min delayed</span>
      <span>{online ? "Connected" : "Offline"}</span>
      <span className="ms-auto">
        <GuestBannerInline />
      </span>
    </footer>
  );
}

function GuestBannerInline() {
  const [isGuest, setIsGuest] = useState(false);
  useEffect(() => {
    fetch("/api/profile", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.user?.email === "guest@finverse.demo") setIsGuest(true);
      })
      .catch(() => {});
  }, []);
  return isGuest ? <span>Demo mode — sample data</span> : <span>FinVerse</span>;
}

function MobileBottomNav() {
  const pathname = usePathname();
  const [overdue, setOverdue] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    fetch("/api/bills", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .then((bills: Bill[]) => {
        const today = new Date().toISOString().slice(0, 10);
        setOverdue(
          bills.filter(
            (bill) =>
              bill.dueDate < today && (bill.paidTotal ?? 0) < bill.amount,
          ).length,
        );
      })
      .catch(() => {});
  }, []);
  const items = [
    {
      label: "Dashboard",
      href: "/dashboard",
      icon: "grid" as const,
      active: pathname === "/dashboard",
    },
    {
      label: "Markets",
      href: "/market",
      icon: "chart" as const,
      active: pathname.startsWith("/market"),
    },
    {
      label: "Ask AI",
      href: "/dashboard#insights",
      icon: "bulb" as const,
      active: false,
    },
    {
      label: "Bills",
      href: "/dashboard#bills-and-transactions",
      icon: "calendar" as const,
      active: false,
      badge: overdue,
    },
  ];
  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="fv-mobile-nav fixed inset-x-0 bottom-0 z-40 flex border-t border-dash-border bg-dash-sidebar pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {items.map((item) => (
          <Link
            key={item.label}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${
              item.active ? "text-dash-accent" : "text-dash-muted"
            }`}
          >
            <Icon name={item.icon} className="size-5" />
            {item.label}
            {item.badge != null && item.badge > 0 && (
              <span
                aria-label={`${item.badge} overdue bills`}
                className="absolute top-1 right-1/2 translate-x-4 rounded-full bg-dash-red px-1 text-[10px] font-semibold text-dash-bg"
              >
                {item.badge > 9 ? "9+" : item.badge}
              </span>
            )}
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((value) => !value)}
          className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] text-dash-muted"
        >
          <Icon name="grid" className="size-5" />
          More
        </button>
      </nav>
      {moreOpen && (
        <div
          role="dialog"
          aria-label="More pages"
          className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-dash-border bg-dash-surface p-4 shadow-[0_-16px_40px_rgba(0,0,0,0.35)] md:hidden"
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold">More</p>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMoreOpen(false)}
              className="dash-icon-button !size-8 !min-w-8"
            >
              <Icon name="close" className="size-4" />
            </button>
          </div>
          {[
            { label: "Goals", href: "/dashboard#planning" },
            { label: "Readiness", href: "/readiness" },
            { label: "Settings", href: "/settings" },
          ].map((link) => (
            <Link
              key={link.label}
              href={link.href}
              onClick={() => setMoreOpen(false)}
              className="block rounded-lg px-3 py-3 text-sm hover:bg-dash-raised"
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/"
            onClick={() => setMoreOpen(false)}
            className="block rounded-lg px-3 py-3 text-sm text-dash-muted hover:bg-dash-raised"
          >
            Log out
          </Link>
        </div>
      )}
    </>
  );
}

function ShortcutsSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-[80] grid place-items-center px-4"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-dash-inset/60" aria-hidden="true" />
      <div
        className="glass-dialog relative w-full max-w-md p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="fv-section-title">Keyboard shortcuts</h2>
          <button
            type="button"
            aria-label="Close shortcuts"
            onClick={onClose}
            className="dash-icon-button !size-8 !min-w-8"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <ul className="mt-4 grid gap-2">
          {SHORTCUTS.map((shortcut) => (
            <li
              key={shortcut.keys}
              className="flex items-center justify-between gap-3 text-sm"
            >
              <span className="text-dash-muted">{shortcut.action}</span>
              <kbd className="rounded border border-dash-border px-2 py-0.5 text-xs">
                {shortcut.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function AppShell() {
  const pathname = usePathname();
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closeAll = useCallback(() => {
    setPaletteOpen(false);
    setHelpOpen(false);
  }, []);

  useKeyboardShortcuts({
    onPalette: openPalette,
    onSearch: openPalette,
    onGoDashboard: () => router.push("/dashboard"),
    onGoMarket: () => router.push("/market"),
    onGoAi: () => router.push("/dashboard#insights"),
    onEscape: closeAll,
    onHelp: () => setHelpOpen(true),
  });

  if (!isAppRoute(pathname)) return null;
  return (
    <>
      <GuestBanner />
      <TopBar onOpenPalette={openPalette} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
      <ShortcutsSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
      <StatusBar />
      <MobileBottomNav />
    </>
  );
}
