import type { ErrorEvent } from '@sentry/nestjs';

/**
 * Week 1 (20 Dec 2026): remove personal data before an error leaves the
 * server. FinVerse handles financial data, so Sentry only ever receives
 * the error itself, the route and the request ID, never who the user is
 * or what they sent.
 *
 * Removed: cookies, request bodies, query strings, IP address, user
 * fields, and every header except a short allow-list.
 */
const SAFE_HEADERS = new Set(['user-agent', 'x-request-id', 'content-type']);

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    delete event.request.query_string;
    if (event.request.url) event.request.url = event.request.url.split('?')[0];
    if (event.request.headers) {
      event.request.headers = Object.fromEntries(
        Object.entries(event.request.headers).filter(([name]) =>
          SAFE_HEADERS.has(name.toLowerCase()),
        ),
      );
    }
  }
  delete event.user;
  delete event.server_name;
  return event;
}
