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

export default async function WatchlistRoutePage() {
  await guardProfile("market");
  return (
    <WatchlistPage
      initialTheme={await readWorkspaceTheme()}
      isGuest={(await getGuestSession()) !== null}
    />
  );
}
