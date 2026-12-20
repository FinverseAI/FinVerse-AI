import type { ErrorEvent } from '@sentry/nestjs';
import { scrubEvent } from './sentry-scrub';

describe('scrubEvent', () => {
  it('removes personal data and keeps the request ID', () => {
    const event = {
      type: undefined,
      user: { id: 'u1', email: 'a@example.com', ip_address: '1.2.3.4' },
      server_name: 'host',
      request: {
        url: 'https://example.com/api/goals?name=Laptop',
        query_string: 'name=Laptop',
        cookies: { session: 'secret' },
        data: '{"amount":40000}',
        headers: {
          cookie: 'session=secret',
          authorization: 'Bearer x',
          'x-request-id': 'abc12345',
          'user-agent': 'test',
        },
      },
    } as ErrorEvent;
    const out = scrubEvent(event);
    expect(out.user).toBeUndefined();
    expect(out.server_name).toBeUndefined();
    expect(out.request?.cookies).toBeUndefined();
    expect(out.request?.data).toBeUndefined();
    expect(out.request?.query_string).toBeUndefined();
    expect(out.request?.url).toBe('https://example.com/api/goals');
    expect(out.request?.headers).toEqual({
      'x-request-id': 'abc12345',
      'user-agent': 'test',
    });
  });

  it('leaves an event without a request alone', () => {
    const event = { type: undefined, message: 'boom' } as ErrorEvent;
    expect(scrubEvent(event).message).toBe('boom');
  });
});
