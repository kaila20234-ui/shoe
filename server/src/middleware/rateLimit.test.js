import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failedLoginRateLimit, requestRateLimit } from './rateLimit.js';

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

test('failed-login limit keys attempts by a hash of IP and normalized email', async () => {
  const keys = [];
  const finishHandlers = [];
  const decremented = [];
  const limit = failedLoginRateLimit({
    max: 1,
    increment: async (key) => {
      keys.push(key);
      return { count: keys.length, ttl: 30_000 };
    },
    decrement: async (key) => { decremented.push(key); },
  });
  const request = {
    ip: '203.0.113.1',
    body: { email: 'Customer@Example.com' },
  };
  const response = {
    statusCode: 0,
    headers: {},
    once(event, handler) {
      assert.equal(event, 'finish');
      finishHandlers.push(handler);
    },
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

  await limit(request, response, () => { nextCalls += 1; });
  assert.equal(nextCalls, 1);
  assert.equal(keys[0].startsWith('failed-login:'), true);
  assert.equal(keys[0].includes('Customer@Example.com'), false);

  response.statusCode = 401;
  await finishHandlers[0]();
  assert.equal(decremented.length, 0);

  const blockedResponse = { ...response, headers: {}, statusCode: 0 };
  await limit(request, blockedResponse, () => { nextCalls += 1; });
  assert.equal(blockedResponse.statusCode, 429);
  assert.ok(Number(blockedResponse.headers['Retry-After']) > 0);
  assert.equal(nextCalls, 1);
});

test('successful login attempts do not consume the failed-login allowance', async () => {
  const finishHandlers = [];
  const decremented = [];
  const limit = failedLoginRateLimit({
    increment: async () => ({ count: 1, ttl: 30_000 }),
    decrement: async (key) => { decremented.push(key); },
  });
  const response = {
    statusCode: 200,
    once(_event, handler) {
      finishHandlers.push(handler);
    },
  };

  await limit({ ip: '203.0.113.2', body: { email: 'customer@example.com' } }, response, () => {});
  await finishHandlers[0]();
  assert.equal(decremented.length, 1);
});

test('failed-login rate limit fails closed when Redis is unavailable', async (t) => {
  t.mock.method(console, 'error', () => {});
  const limit = failedLoginRateLimit({
    increment: async () => { throw new Error('Redis unavailable'); },
  });
  let nextError;

  await limit({
    ip: '203.0.113.3',
    body: { email: 'customer@example.com' },
  }, {}, (error) => { nextError = error; });

  assert.equal(nextError.status, 503);
  assert.match(nextError.message, /sign-in protection is temporarily unavailable/i);
});
