"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "../../../auth/client";
import type { AuthUser } from "../../../auth/types";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { useWorkspaceTheme, WorkspaceRail } from "./navigation";
import styles from "./dashboard.module.css";

/** The demo account's email, from the guest fixture (lib/guest.ts). */
export const GUEST_EMAIL = "guest@finverse.demo";

export function isGuestUser(user?: AuthUser): boolean {
  return user?.email === GUEST_EMAIL;
}

export type AppShellNav =
  | "dashboard"
  | "transactions"
  | "bills"
  | "goals"
  | "debts"
  | "readiness"
  | "planning";

/**
 * Shared shell for the revamp's new pages (readiness, planning,
 * transactions, bills, goals). It reuses agent A's WorkspaceRail
 * (navigation.tsx is NOT edited here) with labelled links to every
 * page, so no new page ships a dead nav item. The dashboard keeps its
 * own Sidebar wiring.
 */
export default function AppShell({
  user,
  initialTheme = "dark",
  active,
  title,
  subtitle,
  action,
  children,
}: {
  user?: AuthUser;
  initialTheme?: WorkspaceTheme;
  active: AppShellNav;
  title: string;
  subtitle: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const { theme, toggleTheme } = useWorkspaceTheme(initialTheme);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const guest = isGuestUser(user);

  async function signOut() {
    setSignOutError("");
    setIsSigningOut(true);
    try {
      const { error } = await authClient.signOut();
      if (error)
        throw new Error(
          error.message ?? "Unable to log out. Please try again.",
        );
      fetch("/api/auth/guest", { method: "DELETE" }).catch(() => {});
      router.replace("/");
      router.refresh();
    } catch (error) {
      setSignOutError(
        error instanceof Error
          ? error.message
          : "Unable to log out. Please try again.",
      );
      setIsSigningOut(false);
    }
  }

  return (
    <div
      data-theme={theme}
      className={`${styles.root} dashboard min-h-screen bg-dash-bg font-sans text-dash-text`}
    >
      <a
        href="#page-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-20 focus:z-50 focus:rounded-lg focus:bg-dash-accent focus:p-3 focus:text-dash-bg"
      >
        Skip to content
      </a>
      <div className={styles.trackerBody}>
        <WorkspaceRail
          items={[
            {
              label: "Dashboard",
              icon: "grid",
              href: "/dashboard",
              active: active === "dashboard",
            },
            {
              label: "Transactions",
              icon: "card",
              href: "/transactions",
              active: active === "transactions",
            },
            {
              label: "Bills",
              icon: "calendar",
              href: "/bills",
              active: active === "bills",
            },
            {
              label: "Goals",
              icon: "pig",
              href: "/goals",
              active: active === "goals",
            },
            {
              label: "Debts",
              icon: "card",
              href: "/debts",
              active: active === "debts",
            },
            {
              label: "Readiness",
              icon: "target",
              href: "/readiness",
              active: active === "readiness",
            },
            {
              label: "Planning",
              icon: "wallet",
              href: "/planning",
              active: active === "planning",
            },
            { label: "Market", icon: "chart", href: "/market" },
          ]}
          brandHref="/dashboard"
          brandLabel="FinVerse dashboard"
          navigationLabel="FinVerse navigation"
          user={user}
          onSignOut={signOut}
          isSigningOut={isSigningOut}
          signOutError={signOutError}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <main id="page-content" className={`${styles.trackerMain} space-y-3`}>
          {guest && (
            <p
              role="note"
              className="rounded-lg border border-dash-border bg-dash-surface px-3 py-2 text-xs leading-5 text-dash-muted"
            >
              Demo — sample data, nothing is saved.{" "}
              <Link
                className="font-medium text-dash-accent"
                href="/auth/sign-up"
              >
                Create an account to save your own money
              </Link>
              .
            </p>
          )}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold">{title}</h1>
              <p className="mt-1 text-sm text-dash-muted">{subtitle}</p>
            </div>
            {action}
          </div>
          {signOutError && (
            <p role="alert" className="text-sm text-dash-red">
              {signOutError}
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
