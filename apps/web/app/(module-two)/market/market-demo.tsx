"use client";

/**
 * Demo-price honesty (audit P0, 14 Dec 2026). The guest demo serves
 * seeded fixture prices, so a "Yahoo Finance · 15-min delayed" label
 * would claim a live source the numbers never came from. MarketShell
 * provides this flag (server-known isGuest, else the server's guest
 * check), and every source label reads it to say "Demo prices"
 * instead.
 */
import { createContext, useContext } from "react";

export const MarketDemoContext = createContext(false);

export function useMarketDemo(): boolean {
  return useContext(MarketDemoContext);
}

/** The source line under a price list: live source, or demo fixtures. */
export function priceSourceLabel(demo: boolean, live: string): string {
  return demo ? "Demo prices · sample figures, not live market data" : live;
}
