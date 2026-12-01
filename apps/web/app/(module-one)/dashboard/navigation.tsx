"use client";

/**
 * App navigation (revamp items 16, 18, 23): the dashboard activity
 * tools (Header) and the workspace theme hook. Phase 6 deleted the
 * dead exports WorkspaceRail, Sidebar and ProfileMenu — the Phase 1
 * pill nav replaced the sidebar, no page rendered them, and only
 * their tests imported them. The customisable navigation lives in
 * components/pill-nav.tsx now, sharing lib/nav-prefs.ts.
 */
import { useEffect, useState } from "react";
import {
  workspaceThemeCookie,
  type WorkspaceTheme,
} from "../../../lib/workspace-theme";
import { Icon } from "./ui";
import { shiftMonth } from "./spending-data";
import styles from "./dashboard.module.css";

type HeaderProps = {
  month: string;
  onMonth: (month: string) => void;
  query: string;
  onQuery: (query: string) => void;
  onSearch: () => void;
  onAdd: () => void;
  onNotifications: () => void;
  /** Bills needing attention (overdue or due within a week); shows a badge on the bell. */
  notificationCount?: number;
};

export function Header({
  month,
  onMonth,
  query,
  onQuery,
  onSearch,
  onAdd,
  onNotifications,
  notificationCount = 0,
}: HeaderProps) {
  return (
    <section
      aria-label="FinVerse activity tools"
      className={styles.activityTools}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="dash-icon-button !size-8 !min-w-8"
            aria-label="Previous month"
            disabled={month <= "1900-01"}
            onClick={() => onMonth(shiftMonth(month, -1))}
          >
            <Icon name="left" className="size-3.5" />
          </button>
          <label className="relative">
            <span className="text-on-canvas-muted mr-2 text-xs">
              Activity month
            </span>
            <input
              type="month"
              min="1900-01"
              max="9999-12"
              value={month}
              onChange={(event) => {
                if (
                  event.target.validity.valid &&
                  /^\d{4}-\d{2}$/.test(event.target.value)
                )
                  onMonth(event.target.value);
              }}
              className="fv-input py-2 text-xs text-fv-muted"
            />
          </label>
          <button
            type="button"
            className="dash-icon-button !size-8 !min-w-8"
            aria-label="Next month"
            disabled={month >= "9999-12"}
            onClick={() => onMonth(shiftMonth(month, 1))}
          >
            <Icon name="right" className="size-3.5" />
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSearch();
          }}
          className="surface-inset flex h-10 min-w-36 flex-1 items-center gap-2 border border-fv-hairline px-3"
        >
          <Icon name="search" className="size-4 shrink-0 text-fv-muted" />
          <input
            aria-label="Search transactions"
            placeholder="Search transactions…"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            className="min-w-0 w-full bg-transparent text-xs outline-none placeholder:text-fv-muted"
          />
          <button type="submit" className="text-xs text-fv-ink">
            Search
          </button>
        </form>
        <button
          className="dash-icon-button relative"
          aria-label={
            notificationCount > 0
              ? `Notifications, ${notificationCount} bill${notificationCount === 1 ? "" : "s"} need${notificationCount === 1 ? "s" : ""} attention`
              : "Notifications"
          }
          onClick={onNotifications}
        >
          <Icon name="bell" />
          {notificationCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-fv-volt px-1 text-xs font-semibold text-[#122d28]"
            >
              {notificationCount > 9 ? "9+" : notificationCount}
            </span>
          )}
        </button>
        <button
          className="dash-primary h-8 gap-1.5 px-3 max-sm:ml-auto"
          onClick={onAdd}
        >
          <Icon name="plus" className="size-3.5" />
          Add transaction
        </button>
      </div>
    </section>
  );
}

export function useWorkspaceTheme(initialTheme: WorkspaceTheme) {
  const [theme, setTheme] = useState(initialTheme);

  // The header theme toggle (PreferencesProvider) writes data-theme on
  // <html>; this wrapper's data-theme must follow it, or the dashboard
  // subtree would freeze at the server-rendered theme after a toggle.
  // The observer also picks up OS flips under a System preference.
  useEffect(() => {
    const sync = () => {
      const current = document.documentElement.dataset.theme;
      if (current === "light" || current === "dark") setTheme(current);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.cookie = `${workspaceThemeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.cookie = `${workspaceThemeCookie}=; Path=/dashboard; Max-Age=0; SameSite=Lax`;
    try {
      window.localStorage.setItem("finverse-theme", next);
    } catch {
      // Non-fatal.
    }
    document.documentElement.dataset.theme = next;
    setTheme(next);
  }

  return { theme, toggleTheme };
}
