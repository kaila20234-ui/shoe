import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestRateLimit } from './rateLimit.js';

test('rate limit blocks requests after the configured count and returns Retry-After', async () => {
  let count = 0;
  const limit = requestRateLimit({
    max: 1,
    windowMs: 60_000,
    increment: async () => ({ count: ++count, ttl: 60_000 }),
  });
  const req = { ip: '127.0.0.1' };
  const res = {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalls = 0;

  await limit(req, res, () => { nextCalls += 1; });
  await limit(req, res, () => { nextCalls += 1; });

  assert.equal(nextCalls, 1);
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers['Retry-After']) > 0);
});

test('rate limit fails closed when Redis is unavailable', async (t) => {
  t.mock.method(console, 'error', () => {});
  const limit = requestRateLimit({
    increment: async () => { throw new Error('Redis unavailable'); },
  });
  let nextError;
  await limit({ ip: '127.0.0.1', method: 'POST', baseUrl: '/api/auth', path: '/login' }, {}, (error) => {
    nextError = error;
  });

  assert.equal(nextError.status, 503);
  assert.match(nextError.message, /protection is temporarily unavailable/i);
});
