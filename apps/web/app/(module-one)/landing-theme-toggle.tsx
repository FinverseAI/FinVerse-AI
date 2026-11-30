"use client";

/**
 * Phase 2 — landing theme toggle. The app shell (with its toggle) does
 * not render on the landing page, so the landing carries its own
 * toggle over the same storage key (`finverse-theme`) and
 * `data-theme` attribute the root layout's pre-paint script reads.
 */
import { useState } from "react";
import styles from "./landing.module.css";

export default function LandingThemeToggle() {
  // Read the theme the pre-paint script already applied — no effect
  // needed, so no cascading render on mount.
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    typeof document !== "undefined" &&
    document.documentElement.dataset.theme === "dark"
      ? "dark"
      : "light",
  );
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
