/**
 * Personal data the app keeps in this browser's localStorage, and the
 * rules that stop it leaking from one person to the next on a shared
 * computer.
 *
 * - `clearPersonalStorage()` runs on sign-out and after account
 *   deletion, so the next person at this browser starts clean.
 * - `claimPersonalStorage(ownerId)` runs when the signed-in app loads.
 *   It remembers whose data this browser holds; if a different person
 *   (or a guest) is now signed in, the previous person's data is
 *   removed before it can be shown again.
 *
 * Display preferences (theme, density) are device settings, not
 * personal data, so they are kept.
 */

const OWNER_KEY = "finverse-storage-owner";

/** Exact keys that hold one person's data. */
export const PERSONAL_KEYS = [
  "finverse-onboarding-draft",
  "finverse-optimizer-notes-v1",
  "finverse-saved-screens-v1",
  "finverse-watchlist-groups-v1",
  "finverse-category-rules",
  "finverse-palette-recent",
] as const;

/** Key prefixes for per-item personal data (one key per goal). */
export const PERSONAL_PREFIXES = ["finverse-milestone-seen-"] as const;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function clearPersonalStorage() {
  const store = storage();
  if (!store) return;
  try {
    for (const key of PERSONAL_KEYS) store.removeItem(key);
    const prefixed: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key && PERSONAL_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        prefixed.push(key);
      }
    }
    for (const key of prefixed) store.removeItem(key);
    store.removeItem(OWNER_KEY);
  } catch {
    // Storage blocked (private mode, quota): nothing to clear.
  }
}

/**
 * Record that this browser's personal data belongs to `ownerId`
 * ("guest" for the demo). Returns true when a previous owner's data
 * was removed.
 */
export function claimPersonalStorage(ownerId: string): boolean {
  const store = storage();
  if (!store || !ownerId) return false;
  try {
    const previous = store.getItem(OWNER_KEY);
    let cleared = false;
    if (previous && previous !== ownerId) {
      clearPersonalStorage();
      cleared = true;
    }
    store.setItem(OWNER_KEY, ownerId);
    return cleared;
  } catch {
    return false;
  }
}
