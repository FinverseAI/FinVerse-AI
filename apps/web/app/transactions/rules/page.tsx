import type { Metadata } from "next";
import { guardProfile } from "../../../auth/profile-guard";
import { readWorkspaceTheme } from "../../../lib/workspace-theme-server";
import RulesView from "./rules-view";

export const metadata: Metadata = {
  title: "Categorisation rules",
  robots: { index: false, follow: false },
  description:
    "Rules that categorise matching transactions automatically, going forward only.",
};

export const dynamic = "force-dynamic";

export default async function RulesPage({
  searchParams,
}: {
  searchParams: Promise<{ merchant?: string; category?: string }>;
}) {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  const params = await searchParams;
  return (
    <RulesView
      user={result!.user}
      initialTheme={theme}
      prefillMerchant={params.merchant ?? ""}
      prefillCategory={params.category ?? ""}
    />
  );
}
