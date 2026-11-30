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

export default async function PortfolioRoutePage() {
  await guardProfile("market");
  return (
    <PortfolioPage
      initialTheme={await readWorkspaceTheme()}
      isGuest={(await getGuestSession()) !== null}
    />
  );
}
