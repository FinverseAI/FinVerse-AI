"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import type { AuthUser } from "../../../auth/types";
import type { WorkspaceTheme } from "../../../lib/workspace-theme";
import { useWorkspaceTheme } from "./navigation";
import { PageCustomizer } from "../../../components/page-customizer";
import styles from "./dashboard.module.css";

/** The demo account's email, from the guest fixture (lib/guest.ts). */
export const GUEST_EMAIL = "guest@finverse.demo";

export function isGuestUser(user?: AuthUser): boolean {
  return user?.email === GUEST_EMAIL;
}

/**
 * Shared shell for the revamp's new pages (readiness, planning,
 * transactions, bills, goals). Phase 1: the floating pill nav (root
 * AppShell) replaces the sidebar, so this shell is now just the page
 * header — title, subtitle, guest note — over the page content. Sign-out
 * lives in the header account menu; the theme still seeds from the
 * server cookie and follows the header toggle (navigation.tsx).
 */
export default function AppShell({
  user,
  initialTheme = "light",
  title,
  subtitle,
  action,
  children,
}: {
  user?: AuthUser;
  initialTheme?: WorkspaceTheme;
  title: string;
  subtitle: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { theme } = useWorkspaceTheme(initialTheme);
  const guest = isGuestUser(user);

  return (
    <div
      data-theme={theme}
      className={`${styles.root} dashboard min-h-screen bg-fv-canvas font-sans text-fv-ink`}
    >
      <a
        href="#page-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-20 focus:z-50 focus:rounded-lg focus:bg-fv-volt focus:p-3 focus:text-[#122d28]"
      >
        Skip to content
      </a>
      <div className={styles.trackerBody}>
        <main id="page-content" className={`${styles.trackerMain} space-y-3`}>
          {guest && (
            <p
              role="note"
              className="rounded-lg border border-fv-hairline bg-fv-paper px-3 py-2 text-sm leading-5 text-fv-muted"
            >
              Demo — sample data, nothing is saved.{" "}
              <Link className="font-medium text-fv-gain" href="/auth/sign-up">
                Create an account to save your own money
              </Link>
              .
            </p>
          )}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-fv-serif text-fv-title text-on-canvas">
                {title}
              </h1>
              <p className="text-on-canvas-muted mt-1 text-sm">{subtitle}</p>
            </div>
            {action}
          </div>
          {children}
        </main>
      </div>
      <PageCustomizer />
    </div>
  );
}
