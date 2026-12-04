import { Suspense } from "react";
import type { Metadata } from "next";
import { guardProfile } from "../../../../../auth/profile-guard";
import { getGuestSession } from "../../../../../lib/guest";
import { readWorkspaceTheme } from "../../../../../lib/workspace-theme-server";
import { SectorPage } from "../sector-page";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return {
    title: `${slug} sector`,
    robots: { index: false, follow: false },
    description: `Constituents, average day change and trend for the ${slug} sector of the NIFTY 50 universe.`,
  };
}

export const dynamic = "force-dynamic";

export default async function SectorRoutePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await guardProfile("market");
  return (
    <Suspense
      fallback={
        <div className="grid gap-3" role="status" aria-label="Loading sector">
          <div className="fv-skeleton-text w-1/4" aria-hidden="true" />
          <div className="fv-skeleton h-24 w-full" aria-hidden="true" />
          <div className="fv-skeleton h-64 w-full" aria-hidden="true" />
          <span className="sr-only">Loading sector…</span>
        </div>
      }
    >
      <SectorPage
        slug={slug}
        initialTheme={await readWorkspaceTheme()}
        isGuest={(await getGuestSession()) !== null}
      />
    </Suspense>
  );
}
