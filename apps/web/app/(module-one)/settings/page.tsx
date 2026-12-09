import type { Metadata } from "next";
import { guardProfile } from "../../../auth/profile-guard";
import { PageCustomizer } from "../../../components/page-customizer";
import SettingsForm from "./settings-form";
import { isMockPaymentsEnabled } from "../../../lib/mock-payments";

export const metadata: Metadata = {
  title: "Settings",
  robots: { index: false, follow: false },
  description: "Your profile, display preferences, notifications and data.",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const result = await guardProfile("dashboard");
  return (
    <main className="dashboard settings-shell min-h-screen bg-dash-bg px-4 py-6 text-dash-text md:px-[var(--workspace-content-gutter)] md:py-8">
      <div className="mx-auto max-w-3xl">
        <SettingsForm
          userName={result!.user.name ?? ""}
          mockPaymentsEnabled={isMockPaymentsEnabled()}
        />
      </div>
      <PageCustomizer />
    </main>
  );
}
