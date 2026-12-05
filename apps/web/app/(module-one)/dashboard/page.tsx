import type { Metadata } from "next";
import { guardProfile } from "../../../auth/profile-guard";
import { readWorkspaceTheme } from "../../../lib/workspace-theme-server";
import Dashboard from "./dashboard";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
  description: "Your balance, spending, budgets, and savings at a glance.",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ dialog?: string }>;
}) {
  const result = await guardProfile("dashboard");
  const theme = await readWorkspaceTheme();
  const params = await searchParams;
  // Phase 3 deep-link: /dashboard?dialog=transaction (from the pill
  // nav "Add money" and the header Add menu) opens the form on load.
  // The edit/remove transaction dialogs are deliberately NOT
  // whitelisted: the dialog renders those kinds only for a selected
  // transaction, which a bare URL cannot supply, so deep-linking them
  // opened an empty dialog.
  const requested = params.dialog ?? "";
  const initialDialog = [
    "transaction",
    "transactions",
    "goal",
    "report",
    "notifications",
    "budgets",
  ].includes(requested)
    ? requested
    : null;
  return (
    <Dashboard
      profileData={result!.data}
      initialTheme={theme}
      initialDialog={initialDialog}
    />
  );
}
