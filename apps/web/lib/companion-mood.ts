/**
 * What the AI companion is doing right now, shared between the panel
 * (which knows) and every orb (which shows it): the floating button,
 * the panel header and the chat greeting. A tiny external store, so
 * setting the mood re-renders only the components that read it.
 */
import { useSyncExternalStore } from "react";

export type CompanionMood = "idle" | "thinking" | "speaking";

let mood: CompanionMood = "idle";
const listeners = new Set<() => void>();

export function setCompanionMood(next: CompanionMood) {
  if (next === mood) return;
  mood = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCompanionMood(): CompanionMood {
  return useSyncExternalStore(
    subscribe,
    () => mood,
    () => "idle",
  );
}

let unread = 0;
const unreadListeners = new Set<() => void>();

/** Unread companion updates, so the floating button can ping. */
export function setCompanionUnread(next: number) {
  if (next === unread) return;
  unread = next;
  for (const listener of unreadListeners) listener();
}

export function useCompanionUnread(): number {
  return useSyncExternalStore(
    (listener) => {
      unreadListeners.add(listener);
      return () => unreadListeners.delete(listener);
    },
    () => unread,
    () => 0,
  );
}

export const COMPANION_MOOD_LABEL: Record<CompanionMood, string> = {
  idle: "Ready",
  thinking: "Thinking",
  speaking: "Answering",
};
