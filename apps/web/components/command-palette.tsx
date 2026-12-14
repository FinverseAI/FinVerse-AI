"use client";

/**
 * Command palette (revamp item 19), Bloomberg GO-bar style: jump to any
 * page or stock, run actions, recent items first, full keyboard
 * operation, Esc closes. Trigger: ⌘K / Ctrl+K and the top-bar search.
 * Stocks come from the existing market search API.
 *
 * Item 6 (missing-functionality audit): the five actions now open the
 * actual forms via the ?dialog= deep-links (transaction, bill and goal
 * on the dashboard, holding on the portfolio page, price alert on the
 * watchlist) instead of merely landing on the page. Search also covers
 * the user's own transactions, bills, goals and watchlist (fetched
 * from the account APIs on first query, filtered client-side); a
 * transaction or bill result opens its edit form, a goal opens its
 * detail page, a watched stock opens its alert editor. Guests get no
 * user-data results — guest data is fixtures, never searched.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SearchResult } from "../lib/market";
import { isGuestBrowser } from "../lib/preferences-sync";
import {
  searchUserData,
  toUserSearchData,
  type UserSearchData,
  type UserSearchItem,
} from "../lib/palette-search";
import { Icon } from "../app/(module-one)/dashboard/ui";
import { ASK_FINVERSE_HASH, useOptionalAiChat } from "./global-ai-chat";

type PaletteItem =
  | { kind: "page"; label: string; hint: string; href: string }
  | { kind: "stock"; label: string; hint: string; href: string }
  | { kind: "action"; label: string; hint: string; href: string }
  | UserSearchItem;

const PAGES: PaletteItem[] = [
  {
    kind: "page",
    label: "Dashboard",
    hint: "Your money at a glance",
    href: "/dashboard",
  },
  {
    kind: "page",
    label: "Market overview",
    hint: "Indices, movers and breadth",
    href: "/market",
  },
  {
    kind: "page",
    label: "Portfolio",
    hint: "Holdings and allocation",
    href: "/market/portfolio",
  },
  {
    kind: "page",
    label: "Watchlist",
    hint: "Stocks you follow",
    href: "/market/watchlist",
  },
  {
    kind: "page",
    label: "Screener",
    hint: "Find stocks by filters",
    href: "/market/screener",
  },
  {
    kind: "page",
    label: "Ask FinVerse",
    hint: "AI answers with verified numbers",
    href: ASK_FINVERSE_HASH,
  },
  {
    kind: "page",
    label: "Readiness",
    hint: "Your investment readiness score",
    href: "/readiness",
  },
  {
    kind: "page",
    label: "Settings",
    hint: "Profile, display and notifications",
    href: "/settings",
  },
];

/**
 * The five actions open the real forms through the ?dialog= deep-links
 * the pages already support — not just the page they live on. "Add
 * money" is the same add-transaction form the dashboard's Add menu
 * opens.
 */
const ACTIONS: PaletteItem[] = [
  {
    kind: "action",
    label: "Add transaction",
    hint: "Opens the add-transaction form",
    href: "/dashboard?dialog=transaction",
  },
  {
    kind: "action",
    label: "Add bill",
    hint: "Opens the add-bill form",
    href: "/dashboard?dialog=bill",
  },
  {
    kind: "action",
    label: "Add goal",
    hint: "Opens the add-goal form",
    href: "/dashboard?dialog=goal",
  },
  {
    kind: "action",
    label: "Add holding",
    hint: "Opens the add-holding form",
    href: "/market/portfolio?dialog=holding",
  },
  {
    kind: "action",
    label: "Set price alert",
    hint: "Opens the watchlist alert editor",
    href: "/market/watchlist",
  },
];

const RECENT_KEY = "finverse-palette-recent";
/** User-data search results stay fresh for a minute per palette mount. */
const USER_DATA_TTL_MS = 60_000;

function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(RECENT_KEY) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter((x) => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

async function fetchUserData(): Promise<UserSearchData> {
  const [transactions, bills, profile, watchlist] = await Promise.all([
    fetch("/api/transactions", {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : []))
      .catch(() => []),
    fetch("/api/bills", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .catch(() => []),
    fetch("/api/profile", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null),
    fetch("/api/watchlist", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .catch(() => []),
  ]);
  const goals =
    profile && typeof profile === "object"
      ? (profile as { goals?: unknown }).goals
      : [];
  return toUserSearchData(transactions, bills, goals, watchlist);
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const chat = useOptionalAiChat();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [userData, setUserData] = useState<UserSearchData | null>(null);
  const userCache = useRef<{ at: number; data: UserSearchData } | null>(null);
  const [selected, setSelected] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Reset when the palette opens — render-phase adjustment (the
  // documented pattern for "adjust state when a prop changes").
  const [prevOpen, setPrevOpen] = useState(open);
  if (open && !prevOpen) {
    setPrevOpen(true);
    setQuery("");
    setResults([]);
    setSelected(0);
    setRecent(readRecent());
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  useEffect(() => {
    if (open) requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  useEffect(() => {
    if (!open || query.trim().length < 2) return;
    const timer = setTimeout(() => {
      fetch(`/api/market/search?q=${encodeURIComponent(query.trim())}`, {
        credentials: "same-origin",
        cache: "no-store",
      })
        .then((response) => (response.ok ? response.json() : []))
        .then((data: unknown) => {
          setResults(Array.isArray(data) ? (data as SearchResult[]) : []);
          setSelected(0);
        })
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [query, open]);

  // User-data search: fetched once per minute of palette use, on the
  // first query — never for guests (their data is fixtures, not to
  // be searched or shown as the user's own). A failed fetch just
  // leaves the user's own results out; pages, stocks and actions
  // still search.
  useEffect(() => {
    if (!open || query.trim().length < 2 || isGuestBrowser()) return;
    const cached = userCache.current;
    if (cached && Date.now() - cached.at < USER_DATA_TTL_MS) {
      setUserData(cached.data);
      return;
    }
    let active = true;
    void fetchUserData().then((data) => {
      if (!active) return;
      userCache.current = { at: Date.now(), data };
      setUserData(data);
    });
    return () => {
      active = false;
    };
  }, [query, open]);

  // Short queries show no stock results (no setState-in-effect: the
  // filter is derived during render instead).
  const shownResults = query.trim().length < 2 ? [] : results;
  const stockItems: PaletteItem[] = shownResults.slice(0, 6).map((result) => ({
    kind: "stock",
    label: result.symbol,
    hint: result.name ?? result.exchange ?? "",
    href: `/market/stock/${encodeURIComponent(result.symbol)}`,
  }));
  const userItems: PaletteItem[] = userData
    ? searchUserData(userData, query)
    : [];

  const needle = query.trim().toLowerCase();
  const matchedPages = PAGES.filter(
    (page) =>
      !needle ||
      page.label.toLowerCase().includes(needle) ||
      page.hint.toLowerCase().includes(needle),
  );
  // "Set price alert" opens the editor for the first watched stock
  // when the user has one; otherwise it lands on the watchlist, where
  // every row has its own alert editor.
  const firstWatched = userData?.watchlist[0];
  const matchedActions = ACTIONS.filter(
    (action) =>
      !needle ||
      action.label.toLowerCase().includes(needle) ||
      action.hint.toLowerCase().includes(needle),
  ).map((action) =>
    action.label === "Set price alert" && firstWatched
      ? {
          ...action,
          href: `/market/watchlist?alert=${encodeURIComponent(firstWatched.symbol)}`,
        }
      : action,
  );
  // Recent items first when there is no query.
  const recentPages = !needle
    ? matchedPages
        .filter((page) => recent.includes(page.href))
        .sort((a, b) => recent.indexOf(a.href) - recent.indexOf(b.href))
    : [];
  const otherPages = matchedPages.filter((page) => !recent.includes(page.href));
  const items: PaletteItem[] = [
    ...stockItems,
    ...userItems,
    ...recentPages,
    ...otherPages,
    ...matchedActions,
  ];

  const go = useCallback(
    (item: PaletteItem) => {
      try {
        const next = [
          item.href,
          ...readRecent().filter((h) => h !== item.href),
        ].slice(0, 5);
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // Non-fatal.
      }
      onClose();
      // "Ask FinVerse" opens the chat sidebar in place; every other
      // item navigates.
      if (item.href === ASK_FINVERSE_HASH && chat) chat.openChat();
      else if (item.href === ASK_FINVERSE_HASH)
        router.push(`/dashboard${ASK_FINVERSE_HASH}`);
      else router.push(item.href);
    },
    [chat, onClose, router],
  );

  // Clamp the selection during render instead of in an effect.
  const selectedIndex = Math.min(selected, Math.max(0, items.length - 1));

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[12vh] font-fv-sans"
      onClick={onClose}
    >
      <div
        className="fixed inset-0 bg-fv-ink/55 backdrop-blur-[6px]"
        aria-hidden="true"
      />
      <div
        className="glass-dialog relative w-full max-w-xl overflow-hidden"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setSelected((current) => Math.min(current + 1, items.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setSelected((current) => Math.max(current - 1, 0));
          } else if (event.key === "Enter" && items[selectedIndex]) {
            event.preventDefault();
            go(items[selectedIndex]!);
          }
        }}
      >
        <div className="flex items-center gap-2 border-b border-fv-hairline px-4 py-3">
          <Icon name="search" className="size-4 shrink-0 text-fv-muted" />
          <input
            ref={input}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pages, stocks, actions and your data…"
            aria-label="Search pages, stocks, actions and your data"
            className="min-w-0 flex-1 bg-transparent text-sm text-fv-ink outline-none placeholder:text-fv-muted"
          />
          <kbd className="rounded-full border border-fv-hairline px-1.5 py-0.5 text-xs text-fv-muted">
            Esc
          </kbd>
        </div>
        <ul
          ref={listRef}
          role="listbox"
          aria-label="Results"
          className="max-h-[50vh] overflow-y-auto p-1.5"
        >
          {items.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-fv-muted">
              No matches for “{query}”. Try a page name, a stock symbol, or one
              of your transactions, bills or goals.
            </li>
          )}
          {items.map((item, index) => (
            <li
              key={`${item.kind}-${item.href}`}
              role="option"
              aria-selected={index === selectedIndex}
            >
              <button
                type="button"
                onMouseEnter={() => setSelected(index)}
                onClick={() => go(item)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-fv-ink ${
                  index === selectedIndex
                    ? "fv-on-volt bg-fv-volt font-medium"
                    : ""
                }`}
              >
                <Icon
                  name={
                    item.kind === "stock"
                      ? "chart"
                      : item.kind === "action"
                        ? "plus"
                        : item.kind === "transaction"
                          ? "chart"
                          : item.kind === "bill"
                            ? "calendar"
                            : item.kind === "goal"
                              ? "target"
                              : item.kind === "watchlist"
                                ? "bell"
                                : "grid"
                  }
                  className={`size-4 shrink-0 ${
                    index === selectedIndex ? "fv-on-volt" : "text-fv-muted"
                  }`}
                />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {item.label}
                </span>
                <span
                  className={`hidden truncate text-xs sm:block ${
                    index === selectedIndex ? "fv-on-volt" : "text-fv-muted"
                  }`}
                >
                  {item.hint}
                </span>
                <span
                  className={`shrink-0 text-xs ${
                    index === selectedIndex ? "fv-on-volt" : "text-fv-muted"
                  }`}
                >
                  {item.kind === "stock"
                    ? "Stock"
                    : item.kind === "action"
                      ? "Action"
                      : item.kind === "transaction"
                        ? "Transaction"
                        : item.kind === "bill"
                          ? "Bill"
                          : item.kind === "goal"
                            ? "Goal"
                            : item.kind === "watchlist"
                              ? "Watchlist"
                              : "Page"}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-fv-hairline px-4 py-2 text-xs text-fv-muted">
          <p>↑↓ to move · Enter to open · Esc to close</p>
          <p>Your data stays in your account</p>
        </div>
      </div>
    </div>
  );
}
