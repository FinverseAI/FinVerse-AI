/**
 * Week 3 (20 Dec 2026): one source for the legal pages, the consent
 * checkbox and the consent gate.
 *
 * POLICY_VERSION must equal POLICY_VERSION in
 * apps/backend/src/privacy/privacy.constants.ts (a test checks). Change
 * both when the privacy notice or terms change in a way users must
 * accept again.
 *
 * LEGAL_REVIEWED stays false until a qualified person (for example the
 * university legal/IPR cell) has reviewed the pages; until then every
 * legal page says it is a draft. GRIEVANCE is the named grievance
 * contact the DPDP Act 2023 requires: the team fills it in. Nothing here
 * invents a person or an address.
 */
export const POLICY_VERSION = "2026-12-20";

export const LEGAL_REVIEWED = false;

export const GRIEVANCE: { name: string | null; email: string | null } = {
  name: null,
  email: null,
};

/**
 * Where users get help with the app or a payment. Filled in by the team
 * before FinVerse opens to the public; null shows an honest "not yet
 * published". Never a personal address invented here.
 */
export const SUPPORT: { email: string | null } = {
  email: null,
};

/** Outside recipients, matching PROCESSORS in scripts/data-map.mjs. */
export const PROCESSORS: { name: string; what: string }[] = [
  {
    name: "Neon",
    what: "hosts the database that stores your account and records",
  },
  { name: "Render", what: "hosts the FinVerse web app and API" },
  {
    name: "OpenRouter",
    what: "routes AI questions to the model provider; it receives the figures, categories and words needed for an answer, never your name or email",
  },
  {
    name: "Cashfree",
    what: "processes payments, with the order amount and your name and email",
  },
  {
    name: "Resend or Brevo",
    what: "sends account emails such as confirmation and password reset links",
  },
  { name: "Google", what: "only if you choose to sign in with Google" },
  {
    name: "Sentry",
    what: "receives server error reports with personal data removed, if error tracking is turned on",
  },
];

/** How long things are kept, matching docs/data-map.md and the retention job. */
export const RETENTION: { what: string; kept: string }[] = [
  {
    what: "Your account, financial records, goals, bills and holdings",
    kept: "until you delete your account",
  },
  {
    what: "Payment records",
    kept: "until you delete your account; a legal minimum period is being confirmed in review",
  },
  {
    what: "Companion chat messages",
    kept: "365 days, or until you clear them",
  },
  { what: "Companion updates", kept: "90 days" },
  {
    what: "AI accuracy checks (numbers the AI claimed and the verified values)",
    kept: "180 days",
  },
  { what: "Sign-in sessions", kept: "until you sign out or they expire" },
  {
    what: "Email confirmation and password reset links",
    kept: "until used or expired",
  },
];

export const LEGAL_LINKS = {
  privacy: "/legal/privacy",
  terms: "/legal/terms",
  ai: "/legal/ai-disclaimer",
  refunds: "/legal/refunds",
  support: "/legal/support",
  grievance: "/legal/grievance",
} as const;

/** Record acceptance of the current version. True when the server stored it. */
export async function acceptCurrentPolicy(): Promise<boolean> {
  try {
    const response = await fetch("/api/consent", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ policyVersion: POLICY_VERSION }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
