import type { Instrumentation } from "next";

/**
 * Week 1 (20 Dec 2026): error tracking. Runs once when the server starts.
 * Sentry is only loaded on the Node.js runtime and only when SENTRY_DSN is
 * set, so local development and CI never send anything.
 */
export async function register() {
  // eslint-disable-next-line turbo/no-undeclared-env-vars -- set by Next.js at runtime, not a build input
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SENTRY_DSN) {
    await import("./sentry.server");
  }
}

/** Server errors in pages, route handlers and server actions. */
export const onRequestError: Instrumentation.onRequestError = async (
  ...args
) => {
  // eslint-disable-next-line turbo/no-undeclared-env-vars -- set by Next.js at runtime, not a build input
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.SENTRY_DSN) return;
  const { captureRequestError } = await import("@sentry/nextjs");
  captureRequestError(...args);
};
