"use client";

/**
 * Density system (revamp item 4) + theme + display prefs (item 83).
 * Kite-style Comfortable / Compact toggle, persisted in localStorage
 * first (a profile-preferences API may take over later). The provider
 * sets data-density on <html>; globals.css reads it.
 *
 * Phase 1 (missing-functionality audit, item 7): the preferences
 * also sync to the server (PUT /api/profile/preferences, read back
 * on login from GET /api/profile). localStorage stays the cache and
 * the offline fallback; guests stay local-only. The server wins on
 * login only until the user touches a preference in the session.
 *
 * Phase 1 — Forest & Volt: LIGHT is the default canvas (plan v1.0
 * §1/§3). Theme is a three-way preference — System / Light / Dark —
 * stored in localStorage; the resolved light/dark value is mirrored to
 * the finverse-dashboard-theme cookie so the server-rendered dashboard
 * agrees with the toggle. "System" follows the OS and re-resolves live
 * when the OS flips; with no stored preference the default is light,
 * not the OS value.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  fetchServerPreferences,
  isGuestBrowser,
  schedulePreferencesPush,
  serverPrefsToLocal,
  type DisplayPrefs,
} from "./preferences-sync";
import { readNotificationPrefs } from "./notifications";

export type Density = "comfortable" | "compact";
/** The resolved theme actually applied to data-theme. */
export type Theme = "dark" | "light";
/** What the user picked; "system" follows the OS colour scheme. */
export type ThemePreference = "system" | "light" | "dark";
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

/** The OS colour scheme right now; light when it cannot be read. */
function systemTheme(): Theme {
  if (typeof window === "undefined") return "light";
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

function resolvePreference(preference: ThemePreference): Theme {
  return preference === "system" ? systemTheme() : preference;
}

/** The stored theme preference: localStorage first, then the dashboard cookie. */
function readThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "light";
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === "system" || stored === "light" || stored === "dark")
      return stored;
  } catch {
    // Blocked storage: fall through to the cookie, then the default.
  }
  // No stored preference: an explicit choice made in an earlier
  // session lives only in the dashboard cookie — honour it.
  const cookieTheme = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${THEME_COOKIE}=`))
    ?.split("=")[1];
  return cookieTheme === "dark" ? "dark" : "light";
}

type Prefs = {
  density: Density;
  setDensity: (density: Density) => void;
  /** The resolved light/dark theme applied to the page. */
  theme: Theme;
  /** What the user picked — System, Light or Dark. */
  themePreference: ThemePreference;
  setTheme: (theme: Theme) => void;
  setThemePreference: (preference: ThemePreference) => void;
  toggleTheme: () => void;
  moneyFormat: MoneyFormat;
  setMoneyFormat: (format: MoneyFormat) => void;
  clock: ClockFormat;
  setClock: (clock: ClockFormat) => void;
};

const PrefsContext = createContext<Prefs | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  // Phase 6: every preference initialises to the SSR default. The
  // lazy storage readers that used to live here rendered different
  // markup on a client with stored non-defaults than the server
  // rendered, which failed hydration (React #418 — a stored dark
  // preference made the landing theme toggle render "☀ Light"
  // client-side vs "☾ Dark" server-side; same class for compact
  // density, compact money and 24h clock). The stored values are
  // synced in the mount effect below, after hydration. The
  // before-paint theme script already applied the stored theme to
  // data-theme, so the page never flashes — only the toggle/picker
  // labels settle one paint later.
  const [density, setDensityState] = useState<Density>("comfortable");
  const [themePreference, setThemePreferenceState] =
    useState<ThemePreference>("light");
  // Re-resolve when the OS flips under a System preference.
  const [systemDark, setSystemDark] = useState(() => systemTheme() === "dark");
  useEffect(() => {
    if (themePreference !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) =>
      setSystemDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [themePreference]);
  const theme: Theme =
    themePreference === "system"
      ? systemDark
        ? "dark"
        : "light"
      : themePreference;
  const [moneyFormat, setMoneyFormatState] = useState<MoneyFormat>("full");
  const [clock, setClockState] = useState<ClockFormat>("12h");
  // Item 7 — server sync: a ref mirror of the four display prefs so
  // the (stable) setters can push the full set without stale closures.
  // The setters keep it current; the mount sync seeds it from storage.
  const prefsRef = useRef<DisplayPrefs>({
    density: "comfortable",
    themePreference: "light",
    moneyFormat: "full",
    clock: "12h",
  });
  // The server wins on login only until the user changes a preference
  // in this session — a slow fetch must not clobber a fresh toggle.
  const userChangedPrefs = useRef(false);

  // Mount sync: read the stored preferences after hydration. (The
  // sync runs through a helper so the effect body itself holds no
  // setState call — the repo's react-hooks/set-state-in-effect lint.)
  useEffect(() => {
    const sync = () => {
      const local: DisplayPrefs = {
        density: readStored(DENSITY_KEY, "comfortable", [
          "comfortable",
          "compact",
        ]),
        themePreference: readThemePreference(),
        moneyFormat: readStored(MONEY_FORMAT_KEY, "full", ["full", "compact"]),
        clock: readStored(CLOCK_KEY, "12h", ["12h", "24h"]),
      };
      prefsRef.current = local;
      setDensityState(local.density);
      setThemePreferenceState(local.themePreference);
      setMoneyFormatState(local.moneyFormat);
      setClockState(local.clock);
      setSystemDark(systemTheme() === "dark");
      // Item 7 — sync on login: the server copy (if any) replaces the
      // local cache, and the cache is rewritten so the next load
      // agrees even offline. Guests never fetch.
      if (isGuestBrowser()) return;
      void fetchServerPreferences().then((server) => {
        const incoming = serverPrefsToLocal(server);
        if (!incoming || userChangedPrefs.current) return;
        const next: DisplayPrefs = { ...prefsRef.current, ...incoming };
        prefsRef.current = next;
        setDensityState(next.density);
        store(DENSITY_KEY, next.density);
        setThemePreferenceState(next.themePreference);
        store(THEME_KEY, next.themePreference);
        const resolved = resolvePreference(next.themePreference);
        document.cookie = `${THEME_COOKIE}=${resolved}; Path=/; Max-Age=31536000; SameSite=Lax`;
        setMoneyFormatState(next.moneyFormat);
        store(MONEY_FORMAT_KEY, next.moneyFormat);
        setClockState(next.clock);
        store(CLOCK_KEY, next.clock);
      });
    };
    sync();
  }, []);

  const datasetFirstRun = useRef(true);
  useEffect(() => {
    // The before-paint theme script already set data-theme/data-density
    // from storage; writing the SSR defaults here would flash a stored
    // dark/compact page to light/comfortable for one frame. Skip the
    // first run — later changes (toggle, OS flip) still sync.
    if (datasetFirstRun.current) {
      datasetFirstRun.current = false;
      return;
    }
    document.documentElement.dataset.density = density;
    document.documentElement.dataset.theme = theme;
  }, [density, theme]);

  const setDensity = useCallback((next: Density) => {
    userChangedPrefs.current = true;
    const full: DisplayPrefs = { ...prefsRef.current, density: next };
    prefsRef.current = full;
    store(DENSITY_KEY, next);
    setDensityState(next);
    schedulePreferencesPush(full, readNotificationPrefs());
  }, []);
  const setThemePreference = useCallback((next: ThemePreference) => {
    userChangedPrefs.current = true;
    const full: DisplayPrefs = { ...prefsRef.current, themePreference: next };
    prefsRef.current = full;
    store(THEME_KEY, next);
    // The cookie (and the server-rendered dashboard) only understands
    // a resolved light/dark value.
    const resolved = resolvePreference(next);
    document.cookie = `${THEME_COOKIE}=${resolved}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setThemePreferenceState(next);
    schedulePreferencesPush(full, readNotificationPrefs());
  }, []);
  const setTheme = useCallback(
    (next: Theme) => setThemePreference(next),
    [setThemePreference],
  );
  /** Cycles the preference Light → Dark → System → Light. */
  const toggleTheme = useCallback(() => {
    const next: ThemePreference =
      themePreference === "light"
        ? "dark"
        : themePreference === "dark"
          ? "system"
          : "light";
    setThemePreference(next);
  }, [themePreference, setThemePreference]);
  const setMoneyFormat = useCallback((next: MoneyFormat) => {
    userChangedPrefs.current = true;
    const full: DisplayPrefs = { ...prefsRef.current, moneyFormat: next };
    prefsRef.current = full;
    store(MONEY_FORMAT_KEY, next);
    setMoneyFormatState(next);
    schedulePreferencesPush(full, readNotificationPrefs());
  }, []);
  const setClock = useCallback((next: ClockFormat) => {
    userChangedPrefs.current = true;
    const full: DisplayPrefs = { ...prefsRef.current, clock: next };
    prefsRef.current = full;
    store(CLOCK_KEY, next);
    setClockState(next);
    schedulePreferencesPush(full, readNotificationPrefs());
  }, []);

  const value = useMemo(
    () => ({
      density,
      setDensity,
      theme,
      themePreference,
      setTheme,
      setThemePreference,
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
      themePreference,
      setTheme,
      setThemePreference,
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

/**
 * The preferences when available, null outside the provider (SSR
 * renderToString, unit tests). `Money` reads the money-format
 * preference through this — the throwing `usePreferences()` would
 * break every provider-less render of a figure.
 */
export function usePreferencesOptional(): Prefs | null {
  return useContext(PrefsContext);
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
      className="inline-flex items-center rounded-full border border-fv-hairline bg-fv-paper p-0.5"
    >
      {(["comfortable", "compact"] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={density === option}
          onClick={() => setDensity(option)}
          className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
            density === option
              ? "bg-fv-ink text-fv-canvas"
              : "text-fv-muted hover:text-fv-ink"
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
