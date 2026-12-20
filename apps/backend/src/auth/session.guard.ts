import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AiRateLimiter } from '../ai/ai.rate-limit';

export type AuthenticatedRequest = Request & {
  userId: string;
  /** Week 2: Better Auth's emailVerified for this user (false if absent). */
  emailVerified?: boolean;
};

/**
 * Week 2 (20 Dec 2026): money may only enter a wallet whose owner has
 * confirmed their email. Sign-in itself stays open (accounts made before
 * this date were never sent a verification email).
 */
export function requireVerifiedEmail(request: AuthenticatedRequest): void {
  if (request.emailVerified !== true) {
    throw new ForbiddenException(
      'Confirm your email address before adding money. Use the link we emailed you, or send a new one from Settings.',
    );
  }
}

/** Default per-user budget for state-changing requests (P3, Dec 2026). */
export const DEFAULT_WRITE_RATE_LIMIT_PER_MINUTE = 60;
const WRITE_WINDOW_MS = 60_000;

/**
 * One limiter for the whole process. SessionGuard is provided by each
 * feature module, so Nest builds several guard instances; a per-instance
 * limiter would give every module its own budget. Keeping it here makes
 * "60 writes a minute" mean 60 across the whole API.
 */
let writeLimiter: AiRateLimiter | undefined;

function writeLimiterFor(config: ConfigService): AiRateLimiter {
  if (!writeLimiter) {
    const configured = Number(
      config.get<string>('WRITE_RATE_LIMIT_PER_MINUTE'),
    );
    const perMinute =
      Number.isInteger(configured) && configured > 0
        ? configured
        : DEFAULT_WRITE_RATE_LIMIT_PER_MINUTE;
    writeLimiter = new AiRateLimiter(perMinute, WRITE_WINDOW_MS, {
      upstashUrl: config.get<string>('UPSTASH_REDIS_REST_URL'),
      upstashToken: config.get<string>('UPSTASH_REDIS_REST_TOKEN'),
    });
  }
  return writeLimiter;
}

/** Tests only: forget the shared limiter so each case starts empty. */
export function resetWriteRateLimiterForTests(): void {
  writeLimiter = undefined;
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const baseUrl =
      this.config.get<string>('BETTER_AUTH_URL') ?? 'http://localhost:3000';
    if (!request.headers.cookie)
      throw new UnauthorizedException('Please log in to continue.');
    // B62 (reviewed 2026-11-26): this is the same single source of
    // truth the web forwarder now sends — webOrigin() in
    // apps/web/lib/env.ts is `new URL(BETTER_AUTH_URL).origin`, and
    // the forwarder rewrites the Origin header to it on the
    // server-to-server fetch. No change needed here.
    if (
      request.method !== 'GET' &&
      request.headers.origin !== new URL(baseUrl).origin
    ) {
      throw new ForbiddenException(
        'This request must originate from FinVerse.',
      );
    }

    let response: Response;
    try {
      response = await fetch(
        new URL('/api/auth/get-session?disableCookieCache=true', baseUrl),
        {
          headers: { cookie: request.headers.cookie },
          cache: 'no-store',
          // B45: 'manual' so a redirect is visible as a 3xx response
          // instead of throwing and being misreported as an outage.
          redirect: 'manual',
          signal: AbortSignal.timeout(10000),
        },
      );
    } catch {
      throw new ServiceUnavailableException(
        'The sign-in service is unavailable. Please try again.',
      );
    }
    if (response.status === 401)
      throw new UnauthorizedException(
        'Your session has expired. Please log in again.',
      );
    // B45: a redirect from get-session means there is no usable
    // session to verify (e.g. the auth service bounced to a login
    // page) — that is unauthenticated (401), not an outage (503).
    if (response.status >= 300 && response.status < 400)
      throw new UnauthorizedException(
        'Your session has expired. Please log in again.',
      );
    if (!response.ok)
      throw new ServiceUnavailableException(
        'Unable to verify your session. Please try again.',
      );

    let session: {
      user?: { id?: string; emailVerified?: boolean };
      session?: { expiresAt?: string };
    } | null;
    try {
      session = (await response.json()) as typeof session;
    } catch {
      throw new ServiceUnavailableException(
        'Unable to verify your session. Please try again.',
      );
    }
    if (
      !session?.user?.id ||
      !session.session?.expiresAt ||
      !(Date.parse(session.session.expiresAt) > Date.now())
    ) {
      throw new UnauthorizedException(
        'Your session has expired. Please log in again.',
      );
    }
    request.userId = session.user.id;
    request.emailVerified = session.user.emailVerified === true;
    // P3: cap state-changing requests per verified user. Runs after the
    // identity check so the key is the real user, never a forged body
    // field. The Cashfree webhook and the alerts cron do not use this
    // guard, so provider retries are never throttled here.
    if (
      !READ_METHODS.has(request.method) &&
      !(await writeLimiterFor(this.config).allowAsync(
        `write:${request.userId}`,
      ))
    ) {
      throw new HttpException(
        'Too many changes in a short time. Please wait a minute and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
