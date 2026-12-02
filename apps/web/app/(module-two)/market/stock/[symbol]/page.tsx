import { Suspense } from "react";
import type { Metadata } from "next";
import { guardProfile } from "../../../../../auth/profile-guard";
import { getGuestSession } from "../../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../../lib/workspace-theme-server";
import StockProfile from "./stock-profile";
import Loading from "./loading";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ symbol: string }>;
}): Promise<Metadata> {
  const { symbol } = await params;
  return {
    title: symbol.toUpperCase(),
    robots: { index: false, follow: false },
    description: `Price history, indicators and fundamentals for ${symbol.toUpperCase()}.`,
  };
}

export const dynamic = "force-dynamic";

export default async function StockPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol } = await params;
  await guardProfile("market");
  return (
    <Suspense fallback={<Loading />}>
      <StockProfile
        symbol={symbol.toUpperCase()}
        initialTheme={await readWorkspaceTheme()}
        isGuest={(await getGuestSession()) !== null}
      />
    </Suspense>
  );
}
