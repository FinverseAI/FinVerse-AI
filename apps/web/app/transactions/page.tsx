import type { Metadata } from "next";
import { guardProfile } from "../../auth/profile-guard";
import { readWorkspaceTheme } from "../../lib/workspace-theme-server";
import { todayIst } from "../../lib/market";
import TransactionsView from "./transactions-view";

export const metadata: Metadata = {
  title: "Transactions",
  robots: { index: false, follow: false },
  description:
    "Every transaction, with filters, search, bulk actions and a detail drawer.",
};

export const dynamic = "force-dynamic";

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  const params = await searchParams;
  const requested = params.month ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)
    ? requested
    : todayIst().slice(0, 7);
  return (
    <TransactionsView
      user={result!.user}
      profileData={result!.data}
      initialTheme={theme}
      initialMonth={month}
    />
  );
}
