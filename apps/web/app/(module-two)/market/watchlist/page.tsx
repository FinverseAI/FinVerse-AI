import type { Metadata } from "next";
import { guardProfile } from "../../../../auth/profile-guard";
import { getGuestSession } from "../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../lib/workspace-theme-server";
import WatchlistPage from "../watchlist-page";

export const metadata: Metadata = {
  title: "Watchlist",
  robots: { index: false, follow: false },
  description:
    "Your watched stocks in named groups, with price alerts and a what-changed digest.",
};

export const dynamic = "force-dynamic";

export default async function WatchlistRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ alert?: string }>;
}) {
  await guardProfile("market");
  // Item 6 (command palette): /market/watchlist?alert=SYMBOL opens
  // the price-alert editor for that watched stock on load. An
  // unwatched or unknown symbol just shows the watchlist.
  const params = await searchParams;
  return (
    <WatchlistPage
      initialTheme={await readWorkspaceTheme()}
      isGuest={(await getGuestSession()) !== null}
      initialAlertSymbol={
        typeof params.alert === "string" && params.alert.trim()
          ? params.alert.trim()
          : null
      }
    />
  );
}
