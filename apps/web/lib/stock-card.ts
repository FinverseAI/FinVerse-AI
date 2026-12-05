import type { KeyboardEvent, MouseEvent } from "react";

/**
 * Whole-card stock links (user request, 5 Dec 2026): on market pages a
 * card/row that represents one stock opens that stock's page when
 * clicked anywhere — not just on the name link. The card keeps its
 * inner name <Link> as the real navigation target (so there is never
 * a nested <a>), and the root only forwards the click to it.
 *
 * The pattern is the one StockTable already used: the root is
 * focusable, Enter/Space opens the link, and a click that lands on
 * an inner link/button — or that selects text — is left alone, so
 * Set alert / Add to watchlist / Add holding / Details / Edit /
 * Remove keep working.
 */

/** Stock page URL for a symbol — always encoded, so ^ and = survive the round trip (the f128015 decode fix). */
export function stockCardHref(symbol: string): string {
  return `/market/stock/${encodeURIComponent(symbol)}`;
}

/** Card-level click: open the card's own stock link, unless the click landed on an inner link/button or selected text. */
export function stockCardClick(event: MouseEvent<HTMLElement>): void {
  const target = event.target;
  const onInteractive =
    typeof Element !== "undefined" &&
    target instanceof Element &&
    target.closest("a,button") !== null;
  const hasSelection =
    typeof window !== "undefined" && Boolean(window.getSelection()?.toString());
  if (!onInteractive && !hasSelection) {
    event.currentTarget.querySelector("a")?.click();
  }
}

/** Keyboard twin: Enter / Space on a focused card opens its stock link. */
export function stockCardKeyDown(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    event.currentTarget.querySelector("a")?.click();
  }
}
