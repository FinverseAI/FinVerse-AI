import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Week 1 (20 Dec 2026): every request gets an ID, reused from the web
 * app's X-Request-Id when it sends a well-formed one. The ID is returned
 * in the response and written to one JSON log line per request, so an
 * error a user reports can be traced from the web app to the API log.
 *
 * Only method, path (no query string: it can hold personal data), status
 * and duration are logged. Health and version checks are skipped because
 * Render and the uptime monitor call them every few seconds.
 */
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;
const QUIET = new Set(['/api/health', '/api/version']);

export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.header('x-request-id');
  const requestId =
    incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  (req as Request & { requestId?: string }).requestId = requestId;
  const started = process.hrtime.bigint();
  const path = req.originalUrl.split('?')[0];
  res.on('finish', () => {
    if (QUIET.has(path)) return;
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const line = {
      level: res.statusCode >= 500 ? 'error' : 'info',
      msg: 'request',
      requestId,
      method: req.method,
      path,
      status: res.statusCode,
      ms: Math.round(ms),
    };
    process.stdout.write(`${JSON.stringify(line)}\n`);
  });
  next();
}
