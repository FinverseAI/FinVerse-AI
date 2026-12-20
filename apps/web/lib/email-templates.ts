import type { EmailMessage } from "./email";

/**
 * Week 2 (20 Dec 2026): account emails. Plain, table-free HTML that reads
 * well in every client, always with a plain-text twin. No tracking pixels,
 * no images, no amounts or financial data.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function layout(title: string, body: string): string {
  return `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f4f1ea;font-family:Arial,Helvetica,sans-serif;color:#1d2a22">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<p style="margin:0 0 16px;font-weight:700;letter-spacing:.04em;color:#1f4d36">FINVERSE</p>
<h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(title)}</h1>
${body}
<p style="margin:24px 0 0;font-size:12px;color:#5b6b61">You received this because of activity on your FinVerse account. If it wasn't you, you can ignore this email; your account has not changed.</p>
</div></body></html>`;
}

function button(url: string, label: string): string {
  const safe = escapeHtml(url);
  return `<p style="margin:20px 0"><a href="${safe}" style="display:inline-block;background:#1f4d36;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:700">${escapeHtml(label)}</a></p>
<p style="font-size:12px;color:#5b6b61;word-break:break-all">Or paste this link into your browser: ${safe}</p>`;
}

function greeting(name: string | null | undefined): string {
  return name ? `Hi ${name},` : "Hi,";
}

export function verifyEmailMessage(
  to: string,
  name: string | null | undefined,
  url: string,
): EmailMessage {
  const title = "Confirm your email address";
  return {
    to,
    subject: "Confirm your FinVerse email",
    html: layout(
      title,
      `<p>${escapeHtml(greeting(name))}</p><p>Confirm this address to finish setting up FinVerse. You need a confirmed email before adding money to your wallet.</p>${button(url, "Confirm email")}<p style="font-size:13px">This link works once and expires in 1 hour.</p>`,
    ),
    text: `${greeting(name)}\n\nConfirm this address to finish setting up FinVerse. You need a confirmed email before adding money to your wallet.\n\nConfirm email: ${url}\n\nThis link works once and expires in 1 hour.`,
  };
}

export function resetPasswordMessage(
  to: string,
  name: string | null | undefined,
  url: string,
): EmailMessage {
  const title = "Reset your password";
  return {
    to,
    subject: "Reset your FinVerse password",
    html: layout(
      title,
      `<p>${escapeHtml(greeting(name))}</p><p>Someone asked to reset the password for this FinVerse account. Choose a new one with the button below.</p>${button(url, "Choose a new password")}<p style="font-size:13px">This link works once and expires in 30 minutes. Resetting signs you out on every device.</p>`,
    ),
    text: `${greeting(name)}\n\nSomeone asked to reset the password for this FinVerse account. Choose a new one here:\n${url}\n\nThis link works once and expires in 30 minutes. Resetting signs you out on every device.`,
  };
}

export function passwordChangedMessage(
  to: string,
  name: string | null | undefined,
): EmailMessage {
  const title = "Your password was changed";
  return {
    to,
    subject: "Your FinVerse password was changed",
    html: layout(
      title,
      `<p>${escapeHtml(greeting(name))}</p><p>The password for your FinVerse account was just changed, and every other device was signed out.</p><p>If this wasn't you, reset your password right away from the login page.</p>`,
    ),
    text: `${greeting(name)}\n\nThe password for your FinVerse account was just changed, and every other device was signed out.\n\nIf this wasn't you, reset your password right away from the login page.`,
  };
}
