"use client";

/**
 * Phase 2 — landing theme toggle. The app shell (with its toggle) does
 * not render on the landing page, so the landing carries its own
 * toggle over the same storage key (`finverse-theme`) and
 * `data-theme` attribute the root layout's pre-paint script reads.
 */
import { useEffect, useState } from "react";
import styles from "./landing.module.css";

export default function LandingThemeToggle() {
  // Phase 6: the initial value MUST be the SSR value ("light") — the
  // pre-paint script already set data-theme="dark" on a stored-dark
  // client, so a lazy initializer reading the attribute renders
  // "☀ Light" where the SSR HTML says "☾ Dark" and fails hydration
  // (React #418). The applied theme is synced in the effect below,
  // after hydration; the page itself is already dark from the first
  // paint, so only the toggle label settles one paint later.
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const sync = () => {
      setTheme(
        document.documentElement.dataset.theme === "dark" ? "dark" : "light",
      );
    };
    sync();
  }, []);
  return (
    <button
      type="button"
      className={styles.themeToggle}
      aria-label={
        theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
      }
      onClick={() => {
        const next = theme === "dark" ? "light" : "dark";
        setTheme(next);
        document.documentElement.dataset.theme = next;
        try {
          window.localStorage.setItem("finverse-theme", next);
        } catch {
          // Non-fatal: the toggle still applies for this visit.
        }
      }}
    >
      {theme === "dark" ? "☀ Light" : "☾ Dark"}
    </button>
  );
}
