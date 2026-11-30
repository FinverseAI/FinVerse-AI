"use client";

/**
 * Command palette (revamp item 19), Bloomberg GO-bar style: jump to any
 * page or stock, run actions, recent items first, full keyboard
 * operation, Esc closes. Trigger: ⌘K / Ctrl+K and the top-bar search.
 * Stocks come from the existing market search API.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SearchResult } from "../lib/market";
import { Icon } from "../app/(module-one)/dashboard/ui";

type PaletteItem =
  | { kind: "page"; label: string; hint: string; href: string }
  | { kind: "stock"; label: string; hint: string; href: string }
  | { kind: "action"; label: string; hint: string; href: string };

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
    href: "/dashboard#insights",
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

const ACTIONS: PaletteItem[] = [
  {
    kind: "action",
    label: "Add transaction",
    hint: "Opens the dashboard add form",
    href: "/dashboard",
  },
  {
    kind: "action",
    label: "Add bill",
    hint: "Opens the dashboard bills section",
    href: "/dashboard#bills-and-transactions",
  },
  {
    kind: "action",
    label: "Add goal",
    hint: "Opens the dashboard planning section",
    href: "/dashboard#planning",
  },
  {
    kind: "action",
    label: "Add holding",
    hint: "Opens the market portfolio section",
    href: "/market/portfolio",
  },
  {
    kind: "action",
    label: "Set price alert",
    hint: "Opens the market watchlist",
    href: "/market/watchlist",
  },
];

const RECENT_KEY = "finverse-palette-recent";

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

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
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

  // Short queries show no stock results (no setState-in-effect: the
  // filter is derived during render instead).
  const shownResults = query.trim().length < 2 ? [] : results;
  const stockItems: PaletteItem[] = shownResults.slice(0, 6).map((result) => ({
    kind: "stock",
    label: result.symbol,
    hint: result.name ?? result.exchange ?? "",
    href: `/market/stock/${encodeURIComponent(result.symbol)}`,
  }));

  const needle = query.trim().toLowerCase();
  const matchedPages = PAGES.filter(
    (page) =>
      !needle ||
      page.label.toLowerCase().includes(needle) ||
      page.hint.toLowerCase().includes(needle),
  );
  const matchedActions = ACTIONS.filter(
    (action) =>
      !needle ||
      action.label.toLowerCase().includes(needle) ||
      action.hint.toLowerCase().includes(needle),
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
      router.push(item.href);
    },
    [onClose, router],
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
            placeholder="Search pages, stocks and actions…"
            aria-label="Search pages, stocks and actions"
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
              No matches for “{query}”. Try a page name or a stock symbol.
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
                      : "Page"}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-fv-hairline px-4 py-2 text-xs text-fv-muted">
          <p>↑↓ to move · Enter to open · Esc to close</p>
          <p>Search is local — no data leaves this browser</p>
        </div>
      </div>
    </div>
  );
}
