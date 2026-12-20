import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "./lib/sentry-scrub";

/**
 * Week 1 (20 Dec 2026): server-side error tracking for the web app.
 * Loaded by instrumentation.ts only on the Node.js runtime and only when
 * SENTRY_DSN is set. No browser SDK: that would need a public DSN and a
 * wider script policy, and most failures happen on the server anyway.
 */
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  release: process.env.RENDER_GIT_COMMIT,
  tracesSampleRate: 0,
  // Sentry 11 collects all of these by default; FinVerse sends none.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: {
      request: { allow: ["user-agent", "x-request-id", "content-type"] },
      response: false,
    },
    httpBodies: [],
    urlQueryParams: false,
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
  beforeSend: scrubEvent,
});
