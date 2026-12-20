import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { requestIdMiddleware } from './request-id.middleware';

function run(headers: Record<string, string>, url = '/api/goals?x=1') {
  const res = Object.assign(new EventEmitter(), {
    statusCode: 200,
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
    },
  });
  const req = {
    method: 'GET',
    originalUrl: url,
    header: (name: string) => headers[name.toLowerCase()],
  };
  const writes: string[] = [];
  const spy = jest
    .spyOn(process.stdout, 'write')
    .mockImplementation((chunk: string | Uint8Array) => {
      writes.push(String(chunk));
      return true;
    });
  const next = jest.fn();
  requestIdMiddleware(
    req as unknown as Request,
    res as unknown as Response,
    next,
  );
  res.emit('finish');
  spy.mockRestore();
  return { res, next, writes };
}

describe('requestIdMiddleware', () => {
  it('reuses a well-formed incoming request ID and returns it', () => {
    const { res, next } = run({ 'x-request-id': 'abc12345-def6' });
    expect(res.headers['x-request-id']).toBe('abc12345-def6');
    expect(next).toHaveBeenCalled();
  });

  it('replaces a malformed request ID with a fresh UUID', () => {
    const { res } = run({ 'x-request-id': 'bad id <script>' });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('logs one JSON line without the query string', () => {
    const { writes } = run({ 'x-request-id': 'abc12345-def6' });
    expect(writes).toHaveLength(1);
    const line = JSON.parse(writes[0]) as Record<string, unknown>;
    expect(line).toMatchObject({
      msg: 'request',
      requestId: 'abc12345-def6',
      method: 'GET',
      path: '/api/goals',
      status: 200,
    });
    expect(writes[0]).not.toContain('x=1');
  });

  it('does not log health checks', () => {
    const { writes } = run({}, '/api/health');
    expect(writes).toHaveLength(0);
  });
});
