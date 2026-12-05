import { Suspense } from "react";
import type { Metadata } from "next";
import { guardProfile } from "../../../../../auth/profile-guard";
import { getGuestSession } from "../../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../../lib/workspace-theme-server";
import StockProfile from "./stock-profile";
import Loading from "./loading";

// Next.js passes the [symbol] param URL-encoded on this build, so a
// link to ^NSMIDCP arrives here as "%5ENSMIDCP" — and the profile
// fetch (which re-encodes with encodeURIComponent) would then ask for
// "%5ENSMIDCP" instead of "^NSMIDCP" and show "Enter a valid symbol".
// Decode once at the page boundary; a malformed escape falls back to
// the raw segment instead of throwing.
function decodeSymbol(raw: string): string {
  try {
    return decodeURIComponent(raw).toUpperCase();
  } catch {
    return raw.toUpperCase();
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ symbol: string }>;
}): Promise<Metadata> {
  const { symbol } = await params;
  const decoded = decodeSymbol(symbol);
  return {
    title: decoded,
    robots: { index: false, follow: false },
    description: `Price history, indicators and fundamentals for ${decoded}.`,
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
        symbol={decodeSymbol(symbol)}
        initialTheme={await readWorkspaceTheme()}
        isGuest={(await getGuestSession()) !== null}
      />
    </Suspense>
  );
}
