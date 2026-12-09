import type { Metadata } from "next";
import { guardProfile } from "../../auth/profile-guard";
import { readWorkspaceTheme } from "../../lib/workspace-theme-server";
import { todayIst } from "../../lib/market";
import { isMockPaymentsEnabled } from "../../lib/mock-payments";
import BillsView from "./bills-view";

export const metadata: Metadata = {
  title: "Bills",
  robots: { index: false, follow: false },
  description:
    "Bills as a calendar, with a 30-day cash-cover forecast. Recording a payment never moves real money; funding a bill via Cashfree collects the amount — it is not paid to the biller.",
};

export const dynamic = "force-dynamic";

export default async function BillsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; add?: string }>;
}) {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  const params = await searchParams;
  const requested = params.month ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)
    ? requested
    : todayIst().slice(0, 7);
  return (
    <BillsView
      mockPaymentsEnabled={isMockPaymentsEnabled()}
      user={result!.user}
      profileData={result!.data}
      initialTheme={theme}
      initialMonth={month}
      initialAdd={params.add === "bill"}
    />
  );
}
