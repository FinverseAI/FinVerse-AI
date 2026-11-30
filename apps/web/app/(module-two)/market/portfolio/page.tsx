import type { Metadata } from "next";
import { guardProfile } from "../../../../auth/profile-guard";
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
  const result = await guardProfile("market");
  return (
    <PortfolioPage
      user={result!.user}
      initialTheme={await readWorkspaceTheme()}
    />
  );
}
