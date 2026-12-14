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
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { authClient } from "../auth/client";
import { DensityToggle, usePreferences } from "../lib/density";
import { useKeyboardShortcuts, SHORTCUTS } from "../lib/keyboard";
import { useToast } from "../lib/toast";
import { ADD_ACTIONS, isAppRoute } from "../lib/nav-prefs";
import { Icon } from "../app/(module-one)/dashboard/ui";
import { CommandPalette } from "./command-palette";
import { GuestBanner } from "./guest";
import { useAiChat } from "./global-ai-chat";
import { FvDialog } from "./fv-dialog";
import { MobileTabBar, PillNav, SectionRail } from "./pill-nav";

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
    <header className="border-b border-fv-hairline bg-fv-paper/95 font-fv-sans backdrop-blur">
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

  if (!isAppRoute(pathname)) return null;
  return (
    <>
      <GuestBanner />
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
    </>
  );
}
