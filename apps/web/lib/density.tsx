"use client";

/**
 * Density system (revamp item 4) + theme + display prefs (item 83).
 * Kite-style Comfortable / Compact toggle, persisted in localStorage
 * first (a profile-preferences API may take over later). The provider
 * sets data-density on <html>; globals.css reads it. Theme is stored
 * the same way and mirrored to the finverse-dashboard-theme cookie so
 * the server-rendered dashboard agrees with the toggle.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Density = "comfortable" | "compact";
export type Theme = "dark" | "light";
export type MoneyFormat = "full" | "compact";
export type ClockFormat = "12h" | "24h";

const DENSITY_KEY = "finverse-density";
const THEME_KEY = "finverse-theme";
const THEME_COOKIE = "finverse-dashboard-theme";
const MONEY_FORMAT_KEY = "finverse-money-format";
const CLOCK_KEY = "finverse-clock";

function readStored<T extends string>(
  key: string,
  fallback: T,
  valid: readonly string[],
): T {
  try {
    if (typeof window === "undefined") return fallback;
    const value = window.localStorage.getItem(key);
    if (value && (valid as readonly string[]).includes(value))
      return value as T;
  } catch {
    // Private mode / blocked storage: fall back to the default.
  }
  return fallback;
}

function store(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Non-fatal: the preference just doesn't persist.
  }
}

type Prefs = {
  density: Density;
  setDensity: (density: Density) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  moneyFormat: MoneyFormat;
  setMoneyFormat: (format: MoneyFormat) => void;
  clock: ClockFormat;
  setClock: (clock: ClockFormat) => void;
};

const PrefsContext = createContext<Prefs | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  // Lazy initialisers read storage on the client only (typeof window
  // guard keeps the server render on defaults); no setState-in-effect.
  const [density, setDensityState] = useState<Density>(() =>
    readStored(DENSITY_KEY, "comfortable", ["comfortable", "compact"]),
  );
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window === "undefined") return "dark";
    const cookieTheme = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${THEME_COOKIE}=`))
      ?.split("=")[1];
    return cookieTheme === "light" || cookieTheme === "dark"
      ? cookieTheme
      : readStored(THEME_KEY, "dark", ["dark", "light"]);
  });
  const [moneyFormat, setMoneyFormatState] = useState<MoneyFormat>(() =>
    readStored(MONEY_FORMAT_KEY, "full", ["full", "compact"]),
  );
  const [clock, setClockState] = useState<ClockFormat>(() =>
    readStored(CLOCK_KEY, "12h", ["12h", "24h"]),
  );

  useEffect(() => {
    document.documentElement.dataset.density = density;
    document.documentElement.dataset.theme = theme;
  }, [density, theme]);

  const setDensity = useCallback((next: Density) => {
    store(DENSITY_KEY, next);
    setDensityState(next);
  }, []);
  const setTheme = useCallback((next: Theme) => {
    store(THEME_KEY, next);
    document.cookie = `${THEME_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setThemeState(next);
  }, []);
  const toggleTheme = useCallback(
    () => setTheme(theme === "dark" ? "light" : "dark"),
    [theme, setTheme],
  );
  const setMoneyFormat = useCallback((next: MoneyFormat) => {
    store(MONEY_FORMAT_KEY, next);
    setMoneyFormatState(next);
  }, []);
  const setClock = useCallback((next: ClockFormat) => {
    store(CLOCK_KEY, next);
    setClockState(next);
  }, []);

  const value = useMemo(
    () => ({
      density,
      setDensity,
      theme,
      setTheme,
      toggleTheme,
      moneyFormat,
      setMoneyFormat,
      clock,
      setClock,
    }),
    [
      density,
      setDensity,
      theme,
      setTheme,
      toggleTheme,
      moneyFormat,
      setMoneyFormat,
      clock,
      setClock,
    ],
  );
  return (
    <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
  );
}

export function usePreferences(): Prefs {
  const prefs = useContext(PrefsContext);
  if (!prefs) {
    throw new Error("usePreferences must be used inside PreferencesProvider");
  }
  return prefs;
}

/** Density only — the hook data tables and lists use. */
export function useDensity(): {
  density: Density;
  setDensity: (density: Density) => void;
} {
  const { density, setDensity } = usePreferences();
  return { density, setDensity };
}

export function DensityToggle() {
  const { density, setDensity } = usePreferences();
  return (
    <div
      role="group"
      aria-label="Density"
      className="inline-flex items-center rounded-lg border border-dash-border bg-dash-surface p-0.5"
    >
      {(["comfortable", "compact"] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={density === option}
          onClick={() => setDensity(option)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
            density === option
              ? "bg-dash-raised text-dash-text"
              : "text-dash-muted hover:text-dash-text"
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
