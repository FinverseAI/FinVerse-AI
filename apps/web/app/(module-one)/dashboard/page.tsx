import type { Metadata } from "next";
import { guardProfile } from "../../../auth/profile-guard";
import { getGuestSession } from "../../../lib/guest";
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
  // Phase 5: the Ask panel disables itself for guests, and the guest
  // cookie is httpOnly — the client cannot read it — so the server
  // passes the session fact down as a prop instead of the panel
  // guessing from document.cookie.
  const guestSession = await getGuestSession();
  // Phase 3 deep-link: /dashboard?dialog=transaction (from the pill
  // nav "Add money" and the header Add menu) opens the form on load.
  const requested = params.dialog ?? "";
  const initialDialog = [
    "transaction",
    "transactions",
    "edit-transaction",
    "remove-transaction",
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
      isGuest={guestSession !== null}
    />
  );
}
