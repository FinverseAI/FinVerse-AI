#!/usr/bin/env node
/**
 * Week 3 (20 Dec 2026): the personal-data map behind the privacy notice.
 *
 * Reads apps/backend/prisma/schema.prisma and joins every model with the
 * hand-written entry below (what it holds, why, how long it is kept, and
 * who outside FinVerse receives any of it). A model with no entry is an
 * error, so a new table cannot ship without being mapped.
 *
 *   node scripts/data-map.mjs          write docs/data-map.md
 *   node scripts/data-map.mjs --check  exit 1 if the doc is stale or a
 *                                      model is unmapped
 *
 * Retention periods marked "until account deletion" are enforced by the
 * ON DELETE CASCADE foreign keys; the timed ones by the retention job
 * (apps/backend/src/maintenance/retention.service.ts). Periods for
 * payment records are an open question for the legal reviewer.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCHEMA = join(root, "apps/backend/prisma/schema.prisma");
const OUT = join(root, "docs/data-map.md");

// Outside recipients, named once so the notice and this map agree.
export const PROCESSORS = {
  neon: "Neon (database hosting, all rows)",
  render:
    "Render (application hosting; data passes through, logs keep request metadata)",
  openrouter:
    "OpenRouter and the model provider it routes to (figures, categories and text needed for the answer; never name or email)",
  cashfree: "Cashfree (payment processing)",
  email:
    "Email provider, Resend or Brevo (address and name for account emails)",
  google: "Google (only when the user signs in with Google)",
  sentry: "Sentry (server errors, with personal data removed; only if enabled)",
};

const UNTIL_DELETION = "Until the account is deleted";

/** @type {Record<string, {personal: boolean, holds: string, purpose: string, retention: string, recipients: (keyof typeof PROCESSORS)[]}>} */
export const ANNOTATIONS = {
  User: {
    personal: true,
    holds: "Name, email, email-confirmed flag, image URL, 2FA flag",
    purpose: "Identify the account and sign the user in",
    retention: UNTIL_DELETION,
    recipients: ["neon", "email", "google", "cashfree"],
  },
  Session: {
    personal: true,
    holds: "Session token, expiry, IP address and browser (user agent)",
    purpose: "Keep the user signed in; show signed-in devices",
    retention: "Until sign-out or expiry (Better Auth default 7 days)",
    recipients: ["neon"],
  },
  Account: {
    personal: true,
    holds: "Sign-in method, password hash, Google tokens",
    purpose: "Authenticate the user",
    retention: UNTIL_DELETION,
    recipients: ["neon", "google"],
  },
  TwoFactor: {
    personal: true,
    holds: "Encrypted authenticator secret and backup codes",
    purpose: "Optional two-step sign-in",
    retention: "Until 2FA is turned off or the account is deleted",
    recipients: ["neon"],
  },
  Verification: {
    personal: true,
    holds: "One-time tokens and hashed login-failure counters",
    purpose: "Email confirmation, password reset, login lockout",
    retention: "Until used or expired; expired rows removed daily",
    recipients: ["neon"],
  },
  AiUsageDaily: {
    personal: true,
    holds:
      "Per day: how many AI calls and tokens the account used, and calls refused by the cap",
    purpose: "Daily AI cost cap (fair use of the shared AI budget)",
    retention: "90 days",
    recipients: ["neon"],
  },
  RecurringTransaction: {
    personal: true,
    holds:
      "Repeating transactions the user set up: name, amount, category, how often, start and end dates",
    purpose: "Adding salary, rent, SIPs and subscriptions automatically",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  AuditEvent: {
    personal: true,
    holds:
      "Account activity: sign-ins with a browser and device summary (no IP address), password and two-step changes, data exports, payment summaries",
    purpose:
      "Showing users their recent account activity so they can spot sign-ins that were not them",
    retention: "365 days, then deleted by the retention job",
    recipients: ["neon"],
  },
  ReconciliationRun: {
    personal: false,
    holds:
      "Results of the payments reconciliation and stuck-order sweep: counts, issue codes, order ids and amounts in paise; no names or emails",
    purpose:
      "Catching payments whose money and effect disagree, and orders stuck after a lost webhook",
    retention: "365 days, then deleted by the retention job",
    recipients: ["neon", "sentry"],
  },
  Feedback: {
    personal: true,
    holds:
      "Feedback text, an optional 1-5 rating, and the app page it was sent from",
    purpose: "Improving FinVerse during the beta",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  ConsentRecord: {
    personal: true,
    holds: "Which policy version the user accepted, and when",
    purpose: "Proof of consent (DPDP Act 2023, section 6)",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  UserFinancialProfile: {
    personal: true,
    holds: "Income, expenses, savings, debts, risk answers, bank name",
    purpose: "Readiness score, budgets and AI explanations",
    retention: UNTIL_DELETION,
    recipients: ["neon", "openrouter"],
  },
  OnboardingProgress: {
    personal: true,
    holds: "Which onboarding steps are done",
    purpose: "Resume onboarding",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  ReadinessScoreHistory: {
    personal: true,
    holds: "Past readiness scores and their inputs",
    purpose: "Show the score over time",
    retention: UNTIL_DELETION,
    recipients: ["neon", "openrouter"],
  },
  CategorisationRule: {
    personal: true,
    holds: "The user's own merchant-to-category rules",
    purpose: "Categorise new transactions",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  UserGoal: {
    personal: true,
    holds: "Goal names, targets and dates",
    purpose: "Goal tracking and AI explanations",
    retention: UNTIL_DELETION,
    recipients: ["neon", "openrouter"],
  },
  UserGoalContribution: {
    personal: true,
    holds: "Amounts added to goals",
    purpose: "Goal progress",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  UserBill: {
    personal: true,
    holds: "Bill names, amounts, due dates",
    purpose: "Bill reminders and the companion's nudges",
    retention: UNTIL_DELETION,
    recipients: ["neon", "openrouter"],
  },
  MonthlyPlanAllocation: {
    personal: true,
    holds: "Monthly budget split",
    purpose: "Planning",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  GoalMilestoneEvent: {
    personal: true,
    holds: "Goal milestones reached",
    purpose: "Notifications",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  UserBillPayment: {
    personal: true,
    holds: "Bills marked paid, with amount and date",
    purpose: "Bill history",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  UserTransaction: {
    personal: true,
    holds: "Transactions: name, amount, category, date, notes",
    purpose: "Spending analysis and AI explanations",
    retention: UNTIL_DELETION,
    recipients: ["neon", "openrouter"],
  },
  Device: {
    personal: true,
    holds: "Paired phone ID, platform, sync counter",
    purpose: "Phone app sync",
    retention: "Until unpaired or the account is deleted",
    recipients: ["neon"],
  },
  AppSyncIdempotencyKey: {
    personal: false,
    holds: "Replay keys for phone sync requests",
    purpose: "Stop a sync being applied twice",
    retention: "30 days (retention job)",
    recipients: ["neon"],
  },
  UserHolding: {
    personal: true,
    holds: "Stocks held, quantity, buy price",
    purpose: "Portfolio view and AI explanations",
    retention: UNTIL_DELETION,
    recipients: ["neon", "openrouter"],
  },
  WatchlistItem: {
    personal: true,
    holds: "Watched stocks and price alerts",
    purpose: "Watchlist and alerts",
    retention: UNTIL_DELETION,
    recipients: ["neon"],
  },
  MarketQuote: {
    personal: false,
    holds: "Public stock prices",
    purpose: "Market pages",
    retention: "Overwritten as prices update",
    recipients: ["neon"],
  },
  MarketHistory: {
    personal: false,
    holds: "Public price history",
    purpose: "Charts",
    retention: "Kept as market reference data",
    recipients: ["neon"],
  },
  MarketFinancials: {
    personal: false,
    holds: "Public company financials",
    purpose: "Stock pages",
    retention: "Kept as market reference data",
    recipients: ["neon"],
  },
  MarketValuation: {
    personal: false,
    holds: "Public valuation figures",
    purpose: "Stock pages",
    retention: "Kept as market reference data",
    recipients: ["neon"],
  },
  MarketNewsHub: {
    personal: false,
    holds: "Public news headlines",
    purpose: "News pages",
    retention: "Kept as market reference data",
    recipients: ["neon"],
  },
  MarketMood: {
    personal: false,
    holds: "Market mood index values",
    purpose: "Market Mood gauge",
    retention: "Kept as market reference data",
    recipients: ["neon"],
  },
  RagDocument: {
    personal: false,
    holds:
      "News text and embeddings for AI search (user_id only on rare user-scoped rows)",
    purpose: "Ground AI answers in sources",
    retention:
      "Kept as reference data; user-scoped rows until account deletion",
    recipients: ["neon", "openrouter"],
  },
  IdempotencyKey: {
    personal: false,
    holds: "Replay keys for write requests",
    purpose: "Stop a payment or write being applied twice",
    retention: "7 days (retention job; keys expire after 24 hours)",
    recipients: ["neon"],
  },
  PaymentOrder: {
    personal: true,
    holds: "Order amount, purpose, status",
    purpose: "Payments",
    retention: `${UNTIL_DELETION} (legal reviewer to confirm a minimum for payment records)`,
    recipients: ["neon", "cashfree"],
  },
  Payment: {
    personal: true,
    holds: "Payment attempts and gateway references",
    purpose: "Payments",
    retention: `${UNTIL_DELETION} (legal reviewer to confirm a minimum for payment records)`,
    recipients: ["neon", "cashfree"],
  },
  WalletLedger: {
    personal: true,
    holds: "Wallet credits and debits",
    purpose: "Wallet balance",
    retention: `${UNTIL_DELETION} (legal reviewer to confirm a minimum for payment records)`,
    recipients: ["neon"],
  },
  Subscription: {
    personal: true,
    holds: "Plan, status, renewal dates",
    purpose: "Subscriptions",
    retention: `${UNTIL_DELETION} (legal reviewer to confirm a minimum for payment records)`,
    recipients: ["neon", "cashfree"],
  },
  SubscriptionPayment: {
    personal: true,
    holds: "Subscription charges",
    purpose: "Subscriptions",
    retention: `${UNTIL_DELETION} (legal reviewer to confirm a minimum for payment records)`,
    recipients: ["neon", "cashfree"],
  },
  Refund: {
    personal: true,
    holds: "Refund amount, reason, status",
    purpose: "Refunds",
    retention: `${UNTIL_DELETION} (legal reviewer to confirm a minimum for payment records)`,
    recipients: ["neon", "cashfree"],
  },
  Payout: {
    personal: true,
    holds: "Withdrawal amount, mode, status, UTR",
    purpose: "Wallet withdrawals",
    retention: `${UNTIL_DELETION} (legal reviewer to confirm a minimum for payment records)`,
    recipients: ["neon", "cashfree"],
  },
  GuardrailCheck: {
    personal: true,
    holds: "Numbers the AI claimed and the verified values",
    purpose: "Measure and improve AI accuracy",
    retention: "180 days (retention job)",
    recipients: ["neon"],
  },
  CompanionRun: {
    personal: false,
    holds: "Which days the companion ran for a user",
    purpose: "Build updates once a day",
    retention: "90 days (retention job)",
    recipients: ["neon"],
  },
  CompanionUpdate: {
    personal: true,
    holds: "Companion updates and the figures behind them",
    purpose: "Updates feed and bell",
    retention: "90 days (retention job)",
    recipients: ["neon", "openrouter"],
  },
  CompanionMessage: {
    personal: true,
    holds: "Companion chat messages",
    purpose: "Conversation memory",
    retention: "365 days (retention job), or until the user clears it",
    recipients: ["neon", "openrouter"],
  },
  CompanionMemory: {
    personal: true,
    holds: "Facts the user chose to save",
    purpose: "Companion memory",
    retention: "Until the user deletes the fact or the account",
    recipients: ["neon", "openrouter"],
  },
};

/** Parse model and table names from a Prisma schema. */
export function parseModels(schema) {
  return [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map((m) => ({
    name: m[1],
    table: m[2].match(/@@map\("([^"]+)"\)/)?.[1] ?? m[1],
  }));
}

export function unmapped(models) {
  return models.map((m) => m.name).filter((n) => !ANNOTATIONS[n]);
}

export function render(models) {
  const lines = [
    "# FinVerse personal-data map",
    "",
    "Generated by `node scripts/data-map.mjs` from `apps/backend/prisma/schema.prisma`.",
    "Do not edit by hand: change the entries in the script and run it again.",
    "CI fails if a table is missing from the map or this file is stale.",
    "",
    "This is the factual basis for the privacy notice (`/legal/privacy`).",
    "It is a draft for legal review, not legal advice.",
    "",
    "## Outside recipients",
    "",
    ...Object.values(PROCESSORS).map((p) => `- ${p}`),
    "",
    "## Tables",
    "",
    "| Table | Personal | What it holds | Purpose | Kept | Sent to |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const m of models) {
    const a = ANNOTATIONS[m.name];
    const to = a.recipients.map((r) => PROCESSORS[r].split(" (")[0]).join(", ");
    lines.push(
      `| \`${m.table}\` | ${a.personal ? "Yes" : "No"} | ${a.holds} | ${a.purpose} | ${a.retention} | ${to} |`,
    );
  }
  const personal = models.filter((m) => ANNOTATIONS[m.name].personal).length;
  lines.push(
    "",
    `${models.length} tables, ${personal} holding personal data.`,
    "",
    "## Open questions for the legal reviewer",
    "",
    "- Payment records are deleted with the account today. Indian law may require keeping some payment records for a minimum period; confirm the period and whether they should be kept, de-identified, after deletion.",
    "- Session rows store the IP address and browser to show signed-in devices. Confirm this purpose is covered by the notice.",
    "",
  );
  return lines.join("\n");
}

const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const models = parseModels(readFileSync(SCHEMA, "utf8"));
  const missing = unmapped(models);
  if (missing.length) {
    console.error(
      `Unmapped tables: ${missing.join(", ")}. Add them to ANNOTATIONS.`,
    );
    process.exit(1);
  }
  const doc = render(models);
  if (process.argv.includes("--check")) {
    const current = readFileSync(OUT, "utf8").replace(/\r\n/g, "\n");
    if (current !== doc) {
      console.error(
        "docs/data-map.md is stale. Run: node scripts/data-map.mjs",
      );
      process.exit(1);
    }
    console.log(`data map ok: ${models.length} tables`);
  } else {
    writeFileSync(OUT, doc);
    console.log(`wrote docs/data-map.md: ${models.length} tables`);
  }
}
