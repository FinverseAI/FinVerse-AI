import type { Metadata } from "next";
import { guardProfile } from "../../../auth/profile-guard";
import { readWorkspaceTheme } from "../../../lib/workspace-theme-server";
import { isMockPaymentsEnabled } from "../../../lib/mock-payments";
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
  searchParams: Promise<{
    dialog?: string;
    id?: string;
    topup?: string;
    order?: string;
  }>;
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
  //
  // Item 6 (command palette, missing-functionality audit): "bill"
  // opens the bills section's add-bill form, and the edit deep-links
  // carry the record id, so the palette can open the real edit form
  // for a transaction (?dialog=edit-transaction&id=…) or a bill
  // (?dialog=bill-edit&id=…) instead of just landing on the page.
  // A missing or unknown id falls back to the list, never an empty
  // dialog.
  const requested = params.dialog ?? "";
  const initialDialog = [
    "transaction",
    "transactions",
    "goal",
    "report",
    // "notifications" was listed but no dialog renders it (an empty
    // dialog opened); notifications live in the top-bar bell now.
    "budgets",
    "bill",
    "edit-transaction",
    "bill-edit",
  ].includes(requested)
    ? requested
    : null;
  return (
    <Dashboard
      mockPaymentsEnabled={isMockPaymentsEnabled()}
      profileData={result!.data}
      initialTheme={theme}
      initialDialog={initialDialog}
      initialRecordId={
        (initialDialog === "edit-transaction" ||
          initialDialog === "bill-edit") &&
        typeof params.id === "string" &&
        params.id.trim()
          ? params.id.trim()
          : null
      }
      // Cashfree Phase C: a top-up return (?topup=done&order=fv_…)
      // opens the payment-status dialog for that order.
      initialTopUpOrder={
        params.topup === "done" &&
        typeof params.order === "string" &&
        params.order.trim()
          ? params.order.trim()
          : null
      }
    />
  );
}
