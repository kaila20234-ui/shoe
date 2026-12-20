import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { test } from 'node:test';
import { User } from '../../models/index.js';
import { encryptMfaSecret, generateMfaSecret } from './mfa.js';
import { forgotPassword, login, refresh, staffLogin } from './auth.controller.js';

function responseRecorder() {
  return {
    cookies: [],
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    cookie(name, value, options) {
      this.cookies.push({ name, value, options });
      return this;
    },
    clearCookie(name, options) {
      this.clearedCookie = { name, options };
      return this;
    },
  };
}

test('login stores rotating refresh tokens in secure HttpOnly cookies and returns a short-lived access token', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.JWT_SECRET = 'customer-session-test-secret';
  process.env.NODE_ENV = 'production';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  });

  const user = {
    id: 'customer-session-test',
    role: 'customer',
    email: 'customer@example.com',
    emailVerified: true,
    isActive: true,
    tokenVersion: 0,
    passwordHash: await bcrypt.hash('correct-password', 4),
    async save() {},
    toJSON() {
      return { id: this.id, role: this.role, email: this.email };
    },
  };
  t.mock.method(User, 'findOne', (filter) => {
    if (filter.email) return { select: async () => user };
    return Promise.resolve(
      filter.customerRefreshTokenHash === user.customerRefreshTokenHash ? user : null,
    );
  });

  const loginResponse = responseRecorder();
  await login({ body: { email: user.email, password: 'correct-password' } }, loginResponse);
  const accessToken = loginResponse.body.data.token;
  const firstCookie = loginResponse.cookies[0];
  const accessPayload = jwt.verify(accessToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });

  assert.equal(firstCookie.name, 'shoestore_customer_refresh');
  assert.equal(firstCookie.options.httpOnly, true);
  assert.equal(firstCookie.options.secure, true);
  assert.equal(firstCookie.options.sameSite, 'lax');
  assert.ok(accessPayload.exp - accessPayload.iat <= 15 * 60);
  assert.equal(
    user.customerRefreshTokenHash,
    createHash('sha256').update(firstCookie.value).digest('hex'),
  );
  assert.equal(loginResponse.body.data.user.id, user.id);

  const refreshResponse = responseRecorder();
  await refresh(
    { get: () => `shoestore_customer_refresh=${firstCookie.value}` },
    refreshResponse,
  );
  assert.notEqual(refreshResponse.cookies[0].value, firstCookie.value);
  assert.equal(
    user.customerRefreshTokenHash,
    createHash('sha256').update(refreshResponse.cookies[0].value).digest('hex'),
  );
  await assert.rejects(
    refresh({ get: () => `shoestore_customer_refresh=${firstCookie.value}` }, responseRecorder()),
    (error) => error.status === 401,
  );
});

test('staff login requires TOTP and starts enrollment before issuing a session', async (t) => {
  const previousSecret = process.env.MFA_ENCRYPTION_KEY;
  process.env.MFA_ENCRYPTION_KEY = 'test-key-with-at-least-thirty-two-bytes';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = previousSecret;
  });

  const user = {
    id: 'staff-mfa-test',
    role: 'admin',
    email: 'admin@example.com',
    emailVerified: true,
    isActive: true,
    passwordHash: await bcrypt.hash('correct-password', 4),
    async save() {},
    toJSON() {
      return { id: this.id, role: this.role, email: this.email };
    },
  };
  t.mock.method(User, 'findOne', () => ({ select: async () => user }));
  const firstResponse = responseRecorder();
  await staffLogin({ body: { email: user.email, password: 'correct-password' } }, firstResponse);

  assert.equal(firstResponse.body.data.mfaSetupRequired, true);
  assert.match(firstResponse.body.data.otpauthUrl, /^otpauth:\/\/totp\//);
  assert.equal(firstResponse.body.data.token, undefined);
  assert.ok(user.staffMfaPendingSecretEncrypted);

  user.staffMfaEnabled = true;
  const secondResponse = responseRecorder();
  await staffLogin({ body: { email: user.email, password: 'correct-password' } }, secondResponse);

  assert.equal(secondResponse.body.data.mfaRequired, true);
  assert.equal(secondResponse.body.data.token, undefined);
  assert.equal(secondResponse.cookies.length, 0);
});

test('invalid staff MFA codes use the generic login failure response', async (t) => {
  const previousSecret = process.env.MFA_ENCRYPTION_KEY;
  process.env.MFA_ENCRYPTION_KEY = 'test-key-with-at-least-thirty-two-bytes';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = previousSecret;
  });

  const user = {
    id: 'staff-mfa-failure-test',
    _id: 'staff-mfa-failure-test',
    role: 'admin',
    email: 'admin@example.com',
    emailVerified: true,
    isActive: true,
    staffMfaEnabled: true,
    staffMfaSecretEncrypted: encryptMfaSecret(generateMfaSecret()),
    loginFailureCount: 0,
    passwordHash: await bcrypt.hash('correct-password', 4),
    async save() {},
    toJSON() {
      return { id: this.id, role: this.role, email: this.email };
    },
  };
  t.mock.method(User, 'findOne', () => ({ select: async () => user }));
  t.mock.method(User, 'findByIdAndUpdate', async () => ({
    loginFailureCount: 1,
    loginLockedUntil: undefined,
  }));
  t.mock.method(console, 'error', () => {});

  await assert.rejects(
    staffLogin({ body: { email: user.email, password: 'correct-password', mfaCode: 'not-a-code' } }, responseRecorder()),
    (error) => error.status === 401 && error.message === 'Email or password is incorrect',
  );
});

test('forgot-password responds before account lookup and email delivery complete', async (t) => {
  let lookupFinished = false;
  t.mock.method(User, 'findOne', async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    lookupFinished = true;
    return null;
  });
  const response = responseRecorder();

  await forgotPassword({ body: { email: 'customer@example.com' } }, response);

  assert.deepEqual(response.body.data, {});
  assert.equal(lookupFinished, false);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(lookupFinished, true);
});
