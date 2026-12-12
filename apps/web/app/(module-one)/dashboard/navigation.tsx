"use client";

/**
 * App navigation (revamp items 16, 18, 23): the dashboard activity
 * tools (Header) and the workspace theme hook. Phase 6 deleted the
 * dead exports WorkspaceRail, Sidebar and ProfileMenu — the Phase 1
 * pill nav replaced the sidebar, no page rendered them, and only
 * their tests imported them. The pill navigation lives in
 * components/pill-nav.tsx now.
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
  onAdd: () => void;
};

export function Header({ month, onMonth, onAdd }: HeaderProps) {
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
            <input
              type="month"
              aria-label="Activity month"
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
              className="fv-input py-2 text-fv-muted"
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
