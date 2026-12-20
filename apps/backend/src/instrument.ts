import * as Sentry from '@sentry/nestjs';
import { scrubEvent } from './sentry-scrub';

/**
 * Week 1 (20 Dec 2026): error tracking. Must be imported before anything
 * else in main.ts so Sentry can hook into Node and Nest.
 *
 * Off unless SENTRY_DSN is set (set it in Render, never in the repo).
 * Errors only: no performance tracing, and no personal data (see
 * dataCollection below and scrubEvent, which runs as a second layer).
 */
const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.RENDER_GIT_COMMIT,
    tracesSampleRate: 0,
    // Sentry 11 collects all of these by default. FinVerse sends none of
    // them: who the user is, what they sent, or values in memory.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { allow: ['user-agent', 'x-request-id', 'content-type'] },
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
}
