/**
 * Display-preference server sync (missing-functionality audit, item 7).
 *
 * Density, theme, money format and the 12/24h clock used to live only
 * in localStorage, so they never followed the user to another device.
 * They are now also stored on the financial profile as the `preferences`
 * JSON object (backend `PUT /api/profile/preferences`, read back on
 * `GET /api/profile`), with localStorage kept as the cache / offline
 * fallback. Guests stay local-only: the guest cookie is the signal,
 * the same one the AI dock uses.
 *
 * Server shape (see ProfileService.savePreferences — unknown keys are
 * dropped server-side, so this module sends only known keys):
 *   { density, theme, currencyFormat, clock24h, notifications, ... }
 * The `...` matters: the server may hold keys this client does not
 * own (e.g. pinnedNav). Every push merges over the last-known server
 * object so a display-pref save never wipes them.
 */
import { GUEST_COOKIE_NAME } from "./guest-client";
import type {
  ClockFormat,
  Density,
  MoneyFormat,
  ThemePreference,
} from "./density";

export type DisplayPrefs = {
  density: Density;
  themePreference: ThemePreference;
  moneyFormat: MoneyFormat;
  clock: ClockFormat;
};

export type NotificationPrefsShape = {
  bills: boolean;
  alerts: boolean;
  weekly: boolean;
};

/** The server `preferences` object, as far as this client knows it. */
export type ServerPreferences = {
  density?: unknown;
  theme?: unknown;
  currencyFormat?: unknown;
  clock24h?: unknown;
  notifications?: unknown;
  pinnedNav?: unknown;
  [key: string]: unknown;
};

/** The guest cookie is httpOnly for the session, but the demo guest
 * cookie is readable client-side — same check the AI dock uses. */
export function isGuestBrowser(): boolean {
  try {
    if (typeof document === "undefined") return false;
    return document.cookie
      .split(";")
      .some((part) => part.trim().startsWith(`${GUEST_COOKIE_NAME}=`));
  } catch {
    return false;
  }
}

function isDensity(value: unknown): value is Density {
  return value === "comfortable" || value === "compact";
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

function isMoneyFormat(value: unknown): value is MoneyFormat {
  return value === "full" || value === "compact";
}

/** Server → local. Only keys actually present (and valid) are
 * returned — a partial server object must never reset the keys it
 * does not hold back to defaults. Null means "no stored
 * preferences": the caller keeps the local cache. */
export function serverPrefsToLocal(
  prefs: ServerPreferences | null | undefined,
): Partial<DisplayPrefs> | null {
  if (!prefs || typeof prefs !== "object") return null;
  const local: Partial<DisplayPrefs> = {};
  if (isDensity(prefs.density)) local.density = prefs.density;
  if (isThemePreference(prefs.theme)) local.themePreference = prefs.theme;
  if (isMoneyFormat(prefs.currencyFormat))
    local.moneyFormat = prefs.currencyFormat;
  if (typeof prefs.clock24h === "boolean")
    local.clock = prefs.clock24h ? "24h" : "12h";
  return local;
}

/** Local (+ notification toggles) → server. The notification keys
 * are the settings form's keys, passed in by the caller so this
 * module never invents its own. */
export function localPrefsToServer(
  local: DisplayPrefs,
  notifications?: NotificationPrefsShape,
): ServerPreferences {
  return {
    density: local.density,
    theme: local.themePreference,
    currencyFormat: local.moneyFormat,
    clock24h: local.clock === "24h",
    ...(notifications ? { notifications: { ...notifications } } : {}),
  };
}

/** Last-known server object, so pushes preserve keys this client
 * does not own (pinnedNav today, anything else tomorrow). */
let lastServerPrefs: ServerPreferences = {};

export function rememberServerPrefs(prefs: ServerPreferences | null): void {
  lastServerPrefs = prefs && typeof prefs === "object" ? { ...prefs } : {};
}

/** Fetch the stored preferences (GET /api/profile). Null for guests
 * and for any failure — the caller keeps localStorage then. */
export async function fetchServerPreferences(): Promise<ServerPreferences | null> {
  if (isGuestBrowser()) return null;
  try {
    const response = await fetch("/api/profile", {
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    const prefs =
      data && typeof data === "object"
        ? (data as { preferences?: unknown }).preferences
        : null;
    if (!prefs || typeof prefs !== "object") return null;
    const server = prefs as ServerPreferences;
    rememberServerPrefs(server);
    return server;
  } catch {
    return null;
  }
}

/** Push the merged preferences (PUT /api/profile/preferences).
 * Guests never push; failures are silent — localStorage stays the
 * fallback and the next push retries. Returns false when nothing
 * was stored server-side. */
export async function pushServerPreferences(
  local: DisplayPrefs,
  notifications?: NotificationPrefsShape,
): Promise<boolean> {
  if (isGuestBrowser()) return false;
  try {
    const body = {
      ...lastServerPrefs,
      ...localPrefsToServer(local, notifications),
    };
    const response = await fetch("/api/profile/preferences", {
      method: "PUT",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return false;
    rememberServerPrefs(body);
    return true;
  } catch {
    return false;
  }
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounced push (500ms): every toggle/switch calls this, the
 * server sees one write per burst. Guests never push. */
export function schedulePreferencesPush(
  local: DisplayPrefs,
  notifications?: NotificationPrefsShape,
): void {
  if (isGuestBrowser()) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void pushServerPreferences(local, notifications);
  }, 500);
}
