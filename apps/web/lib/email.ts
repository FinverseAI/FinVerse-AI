/**
 * Week 2 (20 Dec 2026): transactional email for accounts (verification,
 * password reset, security notices).
 *
 * Provider is chosen by which key is set in the environment (Render, never
 * the repo): RESEND_API_KEY or BREVO_API_KEY, plus EMAIL_FROM
 * ("FinVerse <no-reply@your-domain>"). Plain HTTPS calls, no SDK.
 *
 * With no provider:
 * - local development prints the message (including its link) to the
 *   terminal, so the flows can be tested end to end;
 * - anywhere else sending throws EmailNotConfiguredError. Links are never
 *   written to production logs: a reset link in a log is a password.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super("Email sending is not configured.");
    this.name = "EmailNotConfiguredError";
  }
}

type Provider = "resend" | "brevo" | "dev-log" | "none";

export function emailProvider(env: NodeJS.ProcessEnv = process.env): Provider {
  if (env.RESEND_API_KEY && env.EMAIL_FROM) return "resend";
  if (env.BREVO_API_KEY && env.EMAIL_FROM) return "brevo";
  if (env.NODE_ENV === "development") return "dev-log";
  return "none";
}

/** True when real or local-development email works. */
export function emailEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return emailProvider(env) !== "none";
}

/** "FinVerse <no-reply@x.com>" -> { name, email }. */
export function parseFrom(from: string): { name?: string; email: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return match
    ? { name: match[1] || undefined, email: match[2] ?? from.trim() }
    : { email: from.trim() };
}

export async function sendEmail(
  message: EmailMessage,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const provider = emailProvider(env);
  if (provider === "none") throw new EmailNotConfiguredError();
  if (provider === "dev-log") {
    console.info(
      `[email:dev] to=${message.to} subject="${message.subject}"\n${message.text}`,
    );
    return;
  }

  const from = env.EMAIL_FROM as string;
  const request: {
    url: string;
    headers: Record<string, string>;
    body: unknown;
  } =
    provider === "resend"
      ? {
          url: "https://api.resend.com/emails",
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
          body: {
            from,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text,
          },
        }
      : {
          url: "https://api.brevo.com/v3/smtp/email",
          headers: { "api-key": env.BREVO_API_KEY as string },
          body: {
            sender: parseFrom(from),
            to: [{ email: message.to }],
            subject: message.subject,
            htmlContent: message.html,
            textContent: message.text,
          },
        };

  const response = await fetchImpl(request.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...request.headers },
    body: JSON.stringify(request.body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    // Status only: the provider's body can echo the recipient address.
    throw new Error(`Email provider ${provider} answered ${response.status}.`);
  }
}
