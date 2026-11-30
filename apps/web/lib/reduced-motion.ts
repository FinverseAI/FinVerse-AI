import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Phase 6: the reduced-motion preference as external-store state,
 * shared by the hero morph, the manifesto fill and the sync counter.
 * The server snapshot is false — the server always renders the
 * animated state — and the client snapshot reads matchMedia. A lazy
 * useState initializer would render different markup than the SSR
 * HTML on a reduced-motion client and fail hydration (React #418);
 * useSyncExternalStore is the hydration-safe way to read it: React
 * renders the server snapshot during hydration, then re-renders
 * with the client value instead of erroring. (A synchronous
 * setState-in-effect mount sync is the same idea but trips the
 * repo's react-hooks/set-state-in-effect lint.)
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
