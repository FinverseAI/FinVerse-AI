"use client";

/**
 * App shell — Phase 1, Forest & Volt (plan v1.0 §4/§6): the floating
 * pill nav (components/pill-nav.tsx) replaces both contextual sidebars;
 * this file owns the header, the footer status bar, the ⌘K palette
 * trigger, notifications, the Add menu, the account menu and the
 * keyboard shortcuts. Rendered from the root layout on app routes only
 * — never on the landing page or auth pages.
 *
 * Everything keeps its old function and copy; only the tokens changed.
 * The theme toggle cycles System → Light → Dark (the resolved value is
 * what the page uses); the density toggle, market-status pill and the
 * palette footer are all kept.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authClient } from "../auth/client";
import { DensityToggle, usePreferences } from "../lib/density";
import { useKeyboardShortcuts, SHORTCUTS } from "../lib/keyboard";
import { useToast } from "../lib/toast";
import { ADD_ACTIONS, isAppRoute } from "../lib/nav-prefs";
import {
  buildNotificationFeed,
  buildWeeklySummary,
  readNotificationPrefs,
  type DashboardNotification,
  type FiredAlertForNotification,
  type NotificationPrefs,
  type WeeklySummary,
} from "../lib/notifications";
import { formatINR } from "../lib/money";
import { todayIst } from "../lib/market";
import { Icon } from "../app/(module-one)/dashboard/ui";
import { CommandPalette } from "./command-palette";
import { GuestBanner } from "./guest";
import { FvDialog } from "./fv-dialog";
import { MobileTabBar, PillNav, SectionRail } from "./pill-nav";
import type { Bill } from "../app/(module-one)/dashboard/upcoming-bills";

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

const iconButton =
  "grid size-9 shrink-0 place-items-center rounded-full border border-fv-hairline bg-fv-paper text-fv-muted transition-colors hover:text-fv-ink";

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
  return (
    <div className="relative" ref={menu}>
      <button
        type="button"
        aria-label="Add"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
        className="fv-on-volt inline-flex min-h-9 items-center gap-1 rounded-full bg-fv-volt px-3 text-xs font-bold"
      >
        <Icon name="plus" className="size-3.5" /> Add
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-56 rounded-2xl border border-fv-hairline bg-fv-paper p-1.5 text-fv-ink shadow-[0_16px_40px_rgba(18,45,40,0.25)]"
        >
          {ADD_ACTIONS.map((action) => (
            <a
              key={action.label}
              role="menuitem"
              href={action.href}
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-fv-sage/40"
            >
              <Icon name="plus" className="size-3.5 text-fv-muted" />
              {action.label}
            </a>
          ))}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenPalette();
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-fv-muted hover:bg-fv-sage/40 hover:text-fv-ink"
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
  const [weekly, setWeekly] = useState<WeeklySummary | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs>(() =>
    readNotificationPrefs(),
  );
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  const panel = useRef<HTMLDivElement>(null);

  // Item 13 — the settings toggles gate this panel: the prefs are
  // re-read on every open (the settings page writes the same keys),
  // bills off removes bill reminders, alerts off removes fired price
  // alerts, and weekly on adds the in-app weekly summary below.
  const load = useCallback(async () => {
    const currentPrefs = readNotificationPrefs();
    setPrefs(currentPrefs);
    setState("loading");
    try {
      const [billsResponse, alertsResponse, transactionsResponse] =
        await Promise.all([
          fetch("/api/bills", {
            credentials: "same-origin",
            cache: "no-store",
          }),
          fetch("/api/market/alerts", {
            credentials: "same-origin",
            cache: "no-store",
          }),
          currentPrefs.weekly
            ? fetch("/api/transactions", {
                credentials: "same-origin",
                cache: "no-store",
              })
            : Promise.resolve(null),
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
      setItems(buildNotificationFeed(bills, fired, todayIst(), currentPrefs));
      if (currentPrefs.weekly && transactionsResponse?.ok) {
        const raw: unknown = await transactionsResponse.json();
        const transactions = (Array.isArray(raw) ? raw : []).filter(
          (item): item is { amount: number; date: string } =>
            !!item &&
            typeof item === "object" &&
            typeof (item as { amount?: unknown }).amount === "number" &&
            typeof (item as { date?: unknown }).date === "string",
        );
        setWeekly(buildWeeklySummary(bills, fired, transactions, todayIst()));
      } else {
        setWeekly(null);
      }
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
        className={`${iconButton} relative`}
      >
        <Icon name="bell" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="fv-on-volt absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-fv-volt px-1 text-[11px] font-bold"
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-[22px] border border-fv-hairline bg-fv-paper p-1.5 text-fv-ink shadow-[0_16px_40px_rgba(18,45,40,0.25)]">
          <p className="px-3 py-2 font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
            Notifications
          </p>
          {state === "loading" && (
            <p className="px-3 py-4 text-sm text-fv-muted">Loading…</p>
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
                className="mt-3 inline-flex min-h-9 items-center rounded-full border border-fv-hairline px-4 text-xs font-semibold hover:bg-fv-sage/40"
              >
                Retry
              </button>
            </div>
          )}
          {state === "ready" && prefs.weekly && weekly && (
            <div className="mx-1 mb-1 rounded-xl bg-fv-sage/40 px-3 py-2 text-sm">
              <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
                This week
              </p>
              <p className="mt-1">
                {weekly.billsDue.count === 0
                  ? "No bills due this week."
                  : `${weekly.billsDue.count} bill${weekly.billsDue.count === 1 ? "" : "s"} due this week · ${formatINR(weekly.billsDue.total)}`}
              </p>
              <p className="mt-0.5">
                {weekly.alertsFired.count === 0
                  ? "No price alerts fired this week."
                  : `${weekly.alertsFired.count} alert${weekly.alertsFired.count === 1 ? "" : "s"} fired · ${weekly.alertsFired.symbols.join(", ")}`}
              </p>
              <p className="mt-0.5">
                Spent {formatINR(weekly.spentThisWeek)} in the last 7 days
                {weekly.spentLastWeek > 0
                  ? ` vs ${formatINR(weekly.spentLastWeek)} the 7 days before`
                  : " (nothing recorded the 7 days before)"}
                .
              </p>
            </div>
          )}
          {state === "ready" && items.length === 0 && (
            <p className="px-3 py-4 text-sm text-fv-muted">
              {!prefs.bills && !prefs.alerts
                ? "Bill reminders and price alerts are off in Settings — turn them back on to see them here."
                : "Nothing needs you right now — no bills due soon and no alerts fired."}
            </p>
          )}
          {state === "ready" &&
            items.map((item, index) => (
              <div
                key={index}
                className="rounded-xl px-3 py-2 text-sm hover:bg-fv-sage/40"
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
          <p className="border-t border-fv-hairline px-3 pt-2 pb-1 text-xs text-fv-muted">
            Bill reminders and fired price alerts, as set in Settings →
            Notifications. FinVerse sends no email reminders.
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
        className="grid size-9 place-items-center rounded-full border border-fv-hairline bg-fv-paper text-xs font-semibold text-fv-ink"
      >
        <Icon name="user" className="size-4" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-48 rounded-2xl border border-fv-hairline bg-fv-paper p-1.5 text-fv-ink shadow-[0_16px_40px_rgba(18,45,40,0.25)]">
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="block rounded-xl px-3 py-2 text-sm hover:bg-fv-sage/40"
          >
            Profile
          </Link>
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="block rounded-xl px-3 py-2 text-sm hover:bg-fv-sage/40"
          >
            Settings
          </Link>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void signOut()}
            className="block w-full rounded-xl px-3 py-2 text-left text-sm text-fv-muted hover:bg-fv-sage/40 hover:text-fv-ink"
          >
            {signingOut ? "Logging out…" : "Log out"}
          </button>
        </div>
      )}
    </div>
  );
}

export function TopBar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const { theme, themePreference, toggleTheme, clock } = usePreferences();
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

  const themeIcon =
    themePreference === "system" ? "system" : theme === "dark" ? "sun" : "moon";
  const themeLabel =
    themePreference === "system"
      ? `Theme: System (currently ${theme}) — switch theme`
      : `Theme: ${themePreference} — switch theme`;

  return (
    <header className="sticky top-0 z-40 border-b border-fv-hairline bg-fv-paper/95 font-fv-sans backdrop-blur">
      <div className="flex min-h-14 flex-wrap items-center gap-2 px-3 py-2 md:px-4">
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Search pages and stocks"
          className="flex h-9 min-w-40 flex-1 items-center gap-2 rounded-full border border-fv-hairline bg-fv-canvas px-3 text-sm text-fv-muted hover:text-fv-ink sm:max-w-sm"
        >
          <Icon name="search" className="size-4 shrink-0" />
          <span className="flex-1 truncate text-left">
            Search pages and stocks…
          </span>
          <kbd className="hidden rounded-full border border-fv-hairline px-1.5 py-0.5 text-xs sm:block">
            ⌘K
          </kbd>
        </button>
        <span
          title="NSE hours, excluding holidays"
          className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium md:inline-flex ${
            status.open
              ? "border-fv-gain/40 text-fv-gain"
              : "border-fv-hairline text-fv-muted"
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${
              status.open ? "bg-fv-gain" : "bg-fv-muted"
            }`}
          />
          {status.label}
        </span>
        <span
          className="hidden text-xs text-fv-muted tabular-nums lg:inline"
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
            aria-label={themeLabel}
            title={themeLabel}
            onClick={toggleTheme}
            className={iconButton}
          >
            <Icon name={themeIcon} />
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
      className="fv-status-bar fixed inset-x-0 bottom-0 z-40 hidden h-8 items-center gap-4 bg-fv-ink px-4 font-fv-sans text-xs text-fv-canvas/80 md:flex"
    >
      <span>{status.open ? "● Market open" : "○ Market closed"}</span>
      <span className="tabular-nums">Last sync {sync || "—"} IST</span>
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

function ShortcutsSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <FvDialog
      eyebrow="FinVerse / Keys"
      title="Keyboard shortcuts"
      onClose={onClose}
    >
      <ul className="grid gap-2">
        {SHORTCUTS.map((shortcut) => (
          <li
            key={shortcut.keys}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <span className="text-fv-muted">{shortcut.action}</span>
            <kbd className="rounded-full border border-fv-hairline px-2 py-0.5 text-xs">
              {shortcut.keys}
            </kbd>
          </li>
        ))}
      </ul>
    </FvDialog>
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
      <PillNav onOpenPalette={openPalette} />
      <SectionRail />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
      <ShortcutsSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
      <StatusBar />
      <MobileTabBar />
    </>
  );
}
