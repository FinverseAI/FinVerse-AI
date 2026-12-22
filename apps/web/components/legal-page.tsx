import Link from "next/link";
import type { ReactNode } from "react";
import {
  GRIEVANCE,
  LEGAL_LINKS,
  LEGAL_REVIEWED,
  POLICY_VERSION,
  SUPPORT,
} from "../lib/legal";

/**
 * Week 3 (20 Dec 2026): shared layout for /legal/*. Until LEGAL_REVIEWED
 * is true, every page opens with a plain draft notice, so nobody mistakes
 * a team draft for reviewed legal text.
 */
export function LegalPage({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-dash-bg px-5 py-12 text-dash-text">
      <article className="fv-legal mx-auto max-w-3xl">
        <p className="dash-eyebrow text-dash-accent">{eyebrow}</p>
        <h1 className="mt-2 text-title font-medium tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-dash-muted">Version {POLICY_VERSION}</p>
        {LEGAL_REVIEWED ? null : (
          <p
            role="note"
            className="mt-6 rounded-xl border border-dash-border bg-dash-surface p-4 text-sm leading-6"
          >
            <strong>Draft for review.</strong> This text was written by the
            FinVerse team and has not yet been reviewed by a qualified legal
            professional. It describes how FinVerse works today, but it is not
            legal advice.
          </p>
        )}
        <div className="mt-8 space-y-8 text-[15px] leading-7">{children}</div>
        <nav
          aria-label="Legal pages"
          className="mt-12 flex flex-wrap gap-x-6 gap-y-2 border-t border-dash-border pt-6 text-sm"
        >
          <Link href={LEGAL_LINKS.privacy}>Privacy notice</Link>
          <Link href={LEGAL_LINKS.terms}>Terms of use</Link>
          <Link href={LEGAL_LINKS.ai}>AI disclaimer</Link>
          <Link href={LEGAL_LINKS.refunds}>Refunds and cancellations</Link>
          <Link href={LEGAL_LINKS.support}>Help and support</Link>
          <Link href={LEGAL_LINKS.grievance}>Grievances</Link>
          <Link href="/">FinVerse home</Link>
        </nav>
      </article>
    </main>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** The grievance contact, or an honest "not named yet". */
export function GrievanceContact() {
  if (GRIEVANCE.name && GRIEVANCE.email) {
    return (
      <p>
        Grievance officer: {GRIEVANCE.name},{" "}
        <a href={`mailto:${GRIEVANCE.email}`}>{GRIEVANCE.email}</a>. We reply
        within the time the law requires.
      </p>
    );
  }
  return (
    <p>
      <strong>Grievance officer: to be named.</strong> The team will name a
      grievance contact before FinVerse is opened to the public. Until then, use
      the contact details your FinVerse team gave you.
    </p>
  );
}

/** The support email, or an honest "not published yet". */
export function SupportContact() {
  if (SUPPORT.email) {
    return (
      <p>
        Email <a href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a>.
      </p>
    );
  }
  return (
    <p>
      <strong>Support email: to be published.</strong> The team will publish a
      support address before FinVerse is opened to the public. Until then, use
      Send feedback in the app or the contact details your FinVerse team gave
      you.
    </p>
  );
}
