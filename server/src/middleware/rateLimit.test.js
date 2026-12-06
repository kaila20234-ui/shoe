import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestRateLimit } from './rateLimit.js';

test('rate limit blocks requests after the configured count and returns Retry-After', () => {
  const limit = requestRateLimit({ max: 1, windowMs: 60_000 });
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

  limit(req, res, () => { nextCalls += 1; });
  limit(req, res, () => { nextCalls += 1; });

  assert.equal(nextCalls, 1);
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers['Retry-After']) > 0);
});
