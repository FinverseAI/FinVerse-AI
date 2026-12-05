import type { Metadata } from "next";
import { guardProfile } from "../../../../auth/profile-guard";
import { getGuestSession } from "../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../lib/workspace-theme-server";
import PortfolioPage from "../portfolio-page";

export const metadata: Metadata = {
  title: "Portfolio",
  robots: { index: false, follow: false },
  description:
    "Portfolio value, returns, allocation and performance analytics. Prices come from Yahoo Finance.",
};

export const dynamic = "force-dynamic";

export default async function PortfolioRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ dialog?: string }>;
}) {
  await guardProfile("market");
  // Item 6 (command palette): /market/portfolio?dialog=holding opens
  // the add-holding form on load.
  const params = await searchParams;
  return (
    <PortfolioPage
      initialTheme={await readWorkspaceTheme()}
      isGuest={(await getGuestSession()) !== null}
      initialDialog={params.dialog === "holding" ? "holding" : null}
    />
  );
}
