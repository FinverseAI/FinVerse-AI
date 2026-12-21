"use client";

/**
 * App shell — Phase 1, Forest & Volt (plan v1.0 §4/§6): the floating
 * pill nav (components/pill-nav.tsx) replaces both contextual sidebars;
 * this file owns the header, the ⌘K palette trigger,
 * the Add menu, the account menu and the
 * keyboard shortcuts. Rendered from the root layout on app routes only
 * — never on the landing page or auth pages.
 *
 * Everything keeps its old function and copy; only the tokens changed.
 * The theme toggle cycles System → Light → Dark (the resolved value is
 * what the page uses); the density toggle and the palette footer are
 * all kept.
 */
import Link from "next/link";
import { bellCompanionUpdates, type CompanionUpdate } from "../lib/companion";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { authClient } from "../auth/client";
import {
  claimPersonalStorage,
  clearPersonalStorage,
} from "../lib/personal-storage";
import { DensityToggle, usePreferences } from "../lib/density";
import { useKeyboardShortcuts, SHORTCUTS } from "../lib/keyboard";
import { useToast } from "../lib/toast";
import {
  readNotificationPrefs,
  type NotificationFeedItem,
} from "../lib/notifications";
import { ADD_ACTIONS, isAppRoute } from "../lib/nav-prefs";
import { Icon } from "../app/(module-one)/dashboard/ui";
import { CommandPalette } from "./command-palette";
import { GuestBanner } from "./guest";
import { useAiChat } from "./global-ai-chat";
import { FvDialog } from "./fv-dialog";
import { MobileTabBar, PillNav, SectionRail } from "./pill-nav";
import { VerifyEmailBanner } from "./verify-email-banner";
import { ConsentGate } from "./consent-gate";
import { FeedbackDialog } from "./feedback-dialog";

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

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function dueText(daysUntilDue: number): string {
  if (daysUntilDue < 0) {
    const days = -daysUntilDue;
    return `overdue by ${days} day${days === 1 ? "" : "s"}`;
  }
  if (daysUntilDue === 0) return "due today";
  return `due in ${daysUntilDue} day${daysUntilDue === 1 ? "" : "s"}`;
}

/**
 * Notification bell (audit P0: GET /api/notifications existed but had
 * no caller, so the Settings toggles changed nothing anyone could
 * see). Shows fired price alerts and bill reminders from that feed,
 * filtered by this device's toggles too (guests keep theirs locally).
 * Fetched on mount, every 5 minutes, and whenever it is opened.
 */
function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationFeedItem[] | null>(null);
  // Unread companion updates (16 Dec 2026), bills excluded — the bills
  // feed above already lists them. A failed load just shows none.
  const [companion, setCompanion] = useState<CompanionUpdate[]>([]);
  const [failed, setFailed] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    void fetch("/api/companion/updates", {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => {
        const list = (data as { updates?: unknown } | null)?.updates;
        setCompanion(
          Array.isArray(list)
            ? bellCompanionUpdates(list as CompanionUpdate[])
            : [],
        );
      })
      .catch(() => undefined);
    try {
      const response = await fetch("/api/notifications", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(String(response.status));
      const feed = (await response.json()) as NotificationFeedItem[];
      const prefs = readNotificationPrefs();
      setItems(
        Array.isArray(feed)
          ? feed.filter((item) =>
              item.source === "bill" ? prefs.bills : prefs.alerts,
            )
          : [],
      );
      setFailed(false);
    } catch {
      // Keep whatever was loaded before; say so in the panel.
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 5 * 60 * 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const count = (items?.length ?? 0) + companion.length;
  const label = count === 0 ? "Notifications" : `Notifications, ${count} new`;

  return (
    <div className="relative" ref={menu}>
      <button
        type="button"
        aria-label={label}
        title={label}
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
            className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-fv-volt px-1 text-[11px] leading-4 font-semibold text-fv-forest"
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-fv-hairline bg-fv-paper p-2 text-fv-ink shadow-[0_16px_40px_rgba(18,45,40,0.25)]">
          <div className="flex items-center justify-between px-2 py-1">
            <p className="text-sm font-semibold">Notifications</p>
            <Link
              href="/settings#notifications-heading"
              onClick={() => setOpen(false)}
              className="text-xs text-fv-muted underline-offset-2 hover:text-fv-ink hover:underline"
            >
              Settings
            </Link>
          </div>
          {failed && (
            <p role="status" className="px-2 py-1 text-xs text-fv-muted">
              Couldn&apos;t refresh — showing what was last loaded.
            </p>
          )}
          {items === null && !failed && (
            <p className="px-2 py-3 text-sm text-fv-muted">Loading…</p>
          )}
          {companion.length > 0 && (
            <ul
              aria-label="From your companion"
              className="border-b border-fv-hairline pb-1"
            >
              {companion.map((update) => (
                <li key={`companion-${update.id}`}>
                  <Link
                    href={update.link ?? "/dashboard"}
                    onClick={() => {
                      setOpen(false);
                      setCompanion((list) =>
                        list.filter((u) => u.id !== update.id),
                      );
                      void fetch(
                        `/api/companion/updates/${encodeURIComponent(update.id)}/read`,
                        {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: "{}",
                          credentials: "same-origin",
                        },
                      ).catch(() => undefined);
                    }}
                    className="block rounded-xl px-2 py-2 text-sm hover:bg-fv-sage/40"
                  >
                    <span className="font-medium">{update.title}</span>
                    <span className="block text-xs text-fv-muted">
                      {update.body}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {items !== null && items.length === 0 && companion.length === 0 && (
            <p className="px-2 py-3 text-sm text-fv-muted">
              You&apos;re all caught up. Bill reminders and fired price alerts
              show here.
            </p>
          )}
          {items !== null && items.length > 0 && (
            <ul className="max-h-80 overflow-y-auto">
              {items.map((item) =>
                item.source === "bill" ? (
                  <li key={`bill-${item.billId}`}>
                    <Link
                      href="/bills"
                      onClick={() => setOpen(false)}
                      className="block rounded-xl px-2 py-2 text-sm hover:bg-fv-sage/40"
                    >
                      <span className="font-medium">{item.billName}</span>{" "}
                      <span
                        className={
                          item.daysUntilDue < 0 ? "text-dash-red" : undefined
                        }
                      >
                        {dueText(item.daysUntilDue)}
                      </span>
                      <span className="block text-xs text-fv-muted">
                        {inr.format(item.amountDue)} to pay · due {item.dueDate}
                      </span>
                    </Link>
                  </li>
                ) : (
                  <li key={`alert-${item.alertId}`}>
                    <Link
                      href="/market/alerts"
                      onClick={() => setOpen(false)}
                      className="block rounded-xl px-2 py-2 text-sm hover:bg-fv-sage/40"
                    >
                      <span className="font-medium">{item.symbol}</span> went{" "}
                      {item.alertDirection}{" "}
                      {item.currency === "INR"
                        ? inr.format(item.alertPrice)
                        : `${item.alertPrice}${item.currency ? ` ${item.currency}` : ""}`}
                      <span className="block text-xs text-fv-muted">
                        Price alert fired {item.firedAt.slice(0, 10)}
                      </span>
                    </Link>
                  </li>
                ),
              )}
            </ul>
          )}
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
  const [feedbackOpen, setFeedbackOpen] = useState(false);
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
      // The next person at this browser must not see this person's
      // drafts, notes or saved screens.
      clearPersonalStorage();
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
            onClick={() => {
              setOpen(false);
              setFeedbackOpen(true);
            }}
            className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-fv-sage/40"
          >
            Send feedback
          </button>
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
      {feedbackOpen && (
        <FeedbackDialog onClose={() => setFeedbackOpen(false)} />
      )}
    </div>
  );
}

export function TopBar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const { theme, themePreference, toggleTheme } = usePreferences();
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

  const themeIcon =
    themePreference === "system" ? "system" : theme === "dark" ? "sun" : "moon";
  const themeLabel =
    themePreference === "system"
      ? `Theme: System (currently ${theme}) — switch theme`
      : `Theme: ${themePreference} — switch theme`;

  return (
    // relative z-20: backdrop-blur makes this header its own stacking
    // context, so without an explicit layer the pill menu row below
    // painted over the Add, bell and profile menus (16 Dec 2026).
    <header className="relative z-20 border-b border-fv-hairline bg-fv-paper/95 font-fv-sans backdrop-blur">
      <div className="flex min-h-14 flex-wrap items-center gap-2 px-3 py-2 md:px-4">
        <button
          type="button"
          onClick={onOpenPalette}
          className="flex h-9 min-w-40 flex-1 items-center gap-2 rounded-full border border-fv-hairline bg-fv-canvas px-3 text-sm text-fv-muted hover:text-fv-ink sm:max-w-sm"
        >
          <Icon name="search" className="size-4 shrink-0" />
          <span className="flex-1 truncate text-left">
            Search pages and stocks…
          </span>
          <kbd
            aria-hidden="true"
            className="hidden rounded-full border border-fv-hairline px-1.5 py-0.5 text-xs sm:block"
          >
            ⌘K
          </kbd>
        </button>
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
          <NotificationBell />
          <AddMenu onOpenPalette={onOpenPalette} />
          <AvatarMenu />
        </span>
      </div>
    </header>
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
  const { openChat } = useAiChat();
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
    onGoAi: openChat,
    onEscape: closeAll,
    onHelp: () => setHelpOpen(true),
  });

  // Whose personal data does this browser hold? If someone else (or
  // the guest demo) is now signed in, drop the previous person's
  // drafts, notes and saved screens. Runs once per app load.
  const onAppRoute = isAppRoute(pathname);
  useEffect(() => {
    if (!onAppRoute) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await authClient.getSession();
        let owner = data?.user?.id ?? "";
        if (!owner) {
          const response = await fetch("/api/auth/guest", {
            credentials: "same-origin",
            cache: "no-store",
          });
          const body = response.ok ? await response.json() : null;
          if (body?.guest === true) owner = "guest";
        }
        if (!cancelled && owner) claimPersonalStorage(owner);
      } catch {
        // Offline or auth unreachable: leave storage as it is.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onAppRoute]);

  if (!onAppRoute) return null;
  return (
    <>
      {/* One skip link, first in the page, ahead of the top bar and
          menu: keyboard users jump straight past them. It replaces the
          per-page links that came after the menu (axe "region"). */}
      <a
        href="#fv-page-start"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-fv-volt focus:p-3 focus:text-[#122d28]"
      >
        Skip to content
      </a>
      <GuestBanner />
      <VerifyEmailBanner />
      <ConsentGate />
      {/* 14 Dec 2026: the top bar and the pill menu stick together as
          one solid header, so the menu never sits on top of page
          content (it used to float over it, transparent around the
          pill). */}
      <div className="sticky top-0 z-40">
        <TopBar onOpenPalette={openPalette} />
        <PillNav onOpenPalette={openPalette} />
      </div>
      <SectionRail />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
      <ShortcutsSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
      <MobileTabBar />
      {/* Skip-link target: focus lands here, so the next Tab goes into
          the page content itself. */}
      <div id="fv-page-start" tabIndex={-1} className="outline-none" />
    </>
  );
}
