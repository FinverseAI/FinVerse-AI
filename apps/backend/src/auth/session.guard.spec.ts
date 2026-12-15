import {
  ExecutionContext,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_WRITE_RATE_LIMIT_PER_MINUTE,
  resetWriteRateLimiterForTests,
  SessionGuard,
  type AuthenticatedRequest,
} from './session.guard';

describe('SessionGuard', () => {
  const originalFetch = global.fetch;
  let request: AuthenticatedRequest;
  let guard: SessionGuard;
  let context: ExecutionContext;

  beforeEach(() => {
    request = {
      method: 'POST',
      headers: {
        cookie: 'better-auth.session_token=signed',
        origin: 'http://localhost:3000',
      },
      body: { user_id: 'attacker' },
    } as AuthenticatedRequest;
    guard = new SessionGuard(new ConfigService());
    context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;
  });
  afterEach(() => {
    global.fetch = originalFetch;
    resetWriteRateLimiterForTests();
  });

  it('uses only the identity returned by Better Auth', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      Response.json({
        user: { id: 'verified-user' },
        session: { expiresAt: new Date(Date.now() + 60000).toISOString() },
      }),
    );
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.userId).toBe('verified-user');
    expect(global.fetch).toHaveBeenCalledWith(
      new URL(
        'http://localhost:3000/api/auth/get-session?disableCookieCache=true',
      ),
      expect.objectContaining({
        headers: { cookie: 'better-auth.session_token=signed' },
      }),
    );
  });

  it('rejects missing credentials without contacting the auth server', async () => {
    delete request.headers.cookie;
    global.fetch = jest.fn();
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([undefined, 'https://attacker.example'])(
    'rejects writes from invalid origins %s',
    async (origin) => {
      request.headers.origin = origin;
      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    },
  );

  it.each([
    null,
    { user: { id: 'old' }, session: { expiresAt: '2020-01-01' } },
  ])('rejects invalid or expired sessions', async (session) => {
    global.fetch = jest.fn().mockResolvedValue(Response.json(session));
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('distinguishes an auth outage from an unauthenticated user', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('treats a redirect from get-session as unauthenticated, not an outage (B45)', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: '/login' },
      }),
    );
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({ redirect: 'manual' }),
    );
  });

  it('treats a 500 from get-session as an outage (B45)', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response('error', { status: 500 }));
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  describe('per-user write rate limit', () => {
    const sessionFor = (id: string) =>
      jest.fn().mockImplementation(() =>
        Promise.resolve(
          Response.json({
            user: { id },
            session: {
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            },
          }),
        ),
      );

    it('refuses the write after the per-minute budget with a 429', async () => {
      global.fetch = sessionFor('busy-user');
      for (let i = 0; i < DEFAULT_WRITE_RATE_LIMIT_PER_MINUTE; i += 1) {
        await expect(guard.canActivate(context)).resolves.toBe(true);
      }
      await expect(guard.canActivate(context)).rejects.toMatchObject({
        status: 429,
      });
    });

    it('never limits reads', async () => {
      global.fetch = sessionFor('reader');
      request.method = 'GET';
      for (let i = 0; i < DEFAULT_WRITE_RATE_LIMIT_PER_MINUTE + 5; i += 1) {
        await expect(guard.canActivate(context)).resolves.toBe(true);
      }
    });

    it('keeps a separate budget per user, shared across guard instances', async () => {
      const config = new ConfigService({ WRITE_RATE_LIMIT_PER_MINUTE: '2' });
      const first = new SessionGuard(config);
      const second = new SessionGuard(config);
      global.fetch = sessionFor('user-a');
      await expect(first.canActivate(context)).resolves.toBe(true);
      await expect(second.canActivate(context)).resolves.toBe(true);
      await expect(first.canActivate(context)).rejects.toMatchObject({
        status: 429,
      });
      global.fetch = sessionFor('user-b');
      await expect(second.canActivate(context)).resolves.toBe(true);
    });
  });
});
