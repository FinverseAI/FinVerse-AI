"use client";

import { usePathname } from "next/navigation";
import type { IconName } from "../../(module-one)/dashboard/ui";

/**
 * Market sections are real routes (revamp item 50): every view is
 * shareable and restorable. The hash-tab system is deleted.
 */
export const sections = [
  {
    id: "overview",
    label: "Market",
    icon: "chart",
    href: "/market",
    title: "Market overview",
    description:
      "Follow Indian equities, gold and silver, and the biggest moves across your stocks.",
  },
  {
    id: "portfolio",
    label: "Portfolio",
    icon: "wallet",
    href: "/market/portfolio",
    title: "Your portfolio",
    description: "Track the value, returns and exposure of your holdings.",
  },
  {
    id: "watchlist",
    label: "Watchlist",
    icon: "bell",
    href: "/market/watchlist",
    title: "Your watchlist",
    description:
      "Keep your research notes and price targets alongside the latest quotes.",
  },
  {
    id: "screener",
    label: "Smart Screener",
    icon: "filter",
    href: "/market/screener",
    title: "Smart screener",
    description: "Find stocks by valuation, momentum and moving-average trend.",
  },
  {
    id: "optimizer",
    label: "Optimizer",
    icon: "target",
    href: "/market/optimizer",
    title: "Optimizer",
    description:
      "Explore how changes to your holdings affect portfolio allocation.",
  },
  {
    id: "alerts",
    label: "Price alerts",
    icon: "bell",
    href: "/market/alerts",
    title: "Price alerts",
    description:
      "Create and manage price alerts, and see which ones have fired.",
  },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  title: string;
  description: string;
  icon: IconName;
  href: string;
}>;

export function useMarketSection() {
  const pathname = usePathname();
  if (!pathname) return sections[0];
  if (pathname.startsWith("/market/stock/")) return sections[0];
  return (
    sections.find(
      (section) =>
        section.href === pathname ||
        (section.id !== "overview" && pathname.startsWith(`${section.href}/`)),
    ) ?? sections[0]
  );
}
