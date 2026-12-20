import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { test } from 'node:test';
import { config } from '../../config/env.js';
import { AuditLog, User } from '../../models/index.js';
import { decryptMfaSecret, encryptMfaSecret, generateMfaSecret } from './mfa.js';
import {
  changePassword,
  forgotPassword,
  login,
  logout,
  refreshSession,
  resetPassword,
  staffLogin,
  staffLogout,
} from './auth.controller.js';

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

function base32Decode(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const output = [];
  for (const character of text) {
    value = (value << 5) | alphabet.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

function currentTotp(secret, now = Date.now()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

function stubPasswordBreachLookup(t) {
  t.mock.method(globalThis, 'fetch', async () => new Response(`${'0'.repeat(35)}:1`, { status: 200 }));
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
    _id: 'customer-session-test',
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
  t.mock.method(User, 'findOneAndUpdate', async (filter, update) => {
    if (update.$inc?.tokenVersion) {
      user.tokenVersion += update.$inc.tokenVersion;
      user.customerRefreshTokenHash = undefined;
      user.customerRefreshTokenExpiresAt = undefined;
      return user;
    }
    if (filter.customerRefreshTokenHash !== user.customerRefreshTokenHash) return null;
    Object.assign(user, update.$set);
    return user;
  });
  const consumedTokens = new Map();
  const tokenStore = {
    async remember(hash, metadata) {
      consumedTokens.set(hash, metadata);
    },
    async find(hash) {
      return consumedTokens.get(hash) ?? null;
    },
  };
  const request = (cookie) => ({
    get: (name) => {
      if (name === 'origin') return new URL(config.clientUrl).origin;
      if (name === 'cookie') return `shoestore_customer_refresh=${cookie}`;
      return undefined;
    },
    body: { token: 'body-token-must-be-ignored' },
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
  await refreshSession(request(firstCookie.value), refreshResponse, 'customer', tokenStore);
  assert.notEqual(refreshResponse.cookies[0].value, firstCookie.value);
  assert.equal(
    user.customerRefreshTokenHash,
    createHash('sha256').update(refreshResponse.cookies[0].value).digest('hex'),
  );
  await assert.rejects(
    refreshSession(request(firstCookie.value), responseRecorder(), 'customer', tokenStore),
    (error) => error.status === 401,
  );
  assert.equal(user.tokenVersion, 1);
  assert.equal(user.customerRefreshTokenHash, undefined);
  assert.equal(refreshResponse.body.data.user.id, user.id);
});

test('staff login requires TOTP and starts enrollment before issuing a session', async (t) => {
  const previousSecret = process.env.MFA_ENCRYPTION_KEY;
  const previousJwtSecret = process.env.JWT_SECRET;
  process.env.MFA_ENCRYPTION_KEY = 'test-key-with-at-least-thirty-two-bytes';
  process.env.JWT_SECRET = 'staff-session-audit-test-secret';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = previousSecret;
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  });

  const auditRecords = [];
  t.mock.method(AuditLog, 'create', async (record) => {
    auditRecords.push(record);
    return record;
  });
  const user = {
    id: 'staff-mfa-test',
    name: 'Staff User',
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

  const successfulResponse = responseRecorder();
  await staffLogin({
    body: {
      email: user.email,
      password: 'correct-password',
      mfaCode: currentTotp(decryptMfaSecret(user.staffMfaPendingSecretEncrypted)),
    },
  }, successfulResponse);
  assert.ok(successfulResponse.body.data.token);
  assert.equal(user.staffMfaEnabled, true);

  const secondResponse = responseRecorder();
  await staffLogin({ body: { email: user.email, password: 'correct-password' } }, secondResponse);

  assert.equal(secondResponse.body.data.mfaRequired, true);
  assert.equal(secondResponse.body.data.token, undefined);
  assert.equal(secondResponse.cookies.length, 0);
  assert.deepEqual(auditRecords.map(({ action }) => action), [
    'staff.mfa.enrollment_started',
    'staff.mfa.enrolled',
    'staff.login.success',
  ]);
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
    name: 'Staff User',
    role: 'admin',
    email: 'admin@example.com',
    emailVerified: true,
    isActive: true,
    staffMfaEnabled: true,
    staffMfaSecretEncrypted: encryptMfaSecret(generateMfaSecret()),
    loginFailureCount: 4,
    passwordHash: await bcrypt.hash('correct-password', 4),
    async save() {},
    toJSON() {
      return { id: this.id, role: this.role, email: this.email };
    },
  };
  const auditRecords = [];
  t.mock.method(AuditLog, 'create', async (record) => {
    auditRecords.push(record);
    return record;
  });
  t.mock.method(User, 'findOne', () => ({ select: async () => user }));
  t.mock.method(User, 'findByIdAndUpdate', async () => ({
    loginFailureCount: 5,
    loginLockedUntil: new Date(Date.now() + 15 * 60 * 1000),
  }));
  t.mock.method(console, 'error', () => {});

  await assert.rejects(
    staffLogin({ body: { email: user.email, password: 'correct-password', mfaCode: 'not-a-code' } }, responseRecorder()),
    (error) => error.status === 401 && error.message === 'Email or password is incorrect',
  );
  assert.deepEqual(auditRecords.map(({ action }) => action), [
    'staff.login.failed',
    'staff.login.lockout',
  ]);
  assert.equal(auditRecords[0].meta.reason, 'invalid_mfa');
});

test('password changes and resets write audit events', async (t) => {
  stubPasswordBreachLookup(t);
  const records = [];
  t.mock.method(AuditLog, 'create', async (record) => {
    records.push(record);
    return record;
  });

  const changeUser = {
    id: 'password-change-user',
    name: 'Customer',
    role: 'customer',
    tokenVersion: 1,
    passwordHash: await bcrypt.hash('current-password', 4),
    async save() {},
  };
  t.mock.method(User, 'findById', async () => changeUser);
  await changePassword({
    user: { id: changeUser.id, role: changeUser.role, name: changeUser.name },
    body: { currentPassword: 'current-password', newPassword: 'new-secure-password-123' },
  }, responseRecorder());

  const resetToken = 'password-reset-audit-token';
  const resetUser = {
    id: 'password-reset-user',
    name: 'Customer',
    role: 'customer',
    tokenVersion: 1,
    async save() {},
  };
  t.mock.method(User, 'findOne', async () => resetUser);
  await resetPassword({
    body: { token: resetToken, password: 'new-reset-password-123' },
  }, responseRecorder());

  assert.deepEqual(records.map(({ action }) => action), [
    'auth.password.change',
    'auth.password.reset',
  ]);
});

test('refresh rejects mismatched and missing origins before reading session credentials', async () => {
  const badOriginRequest = {
    get: (name) => name === 'origin' ? 'https://attacker.example' : undefined,
  };
  await assert.rejects(
    refreshSession(badOriginRequest, responseRecorder(), 'customer', {}),
    (error) => error.status === 403,
  );
  await assert.rejects(
    refreshSession({ get: () => undefined }, responseRecorder(), 'customer', {}),
    (error) => error.status === 403,
  );
  await assert.rejects(
    refreshSession({
      body: { token: 'body-token-must-not-be-used' },
      get: (name) => name === 'referer' ? `${config.clientUrl}/login` : undefined,
    }, responseRecorder(), 'customer', {}),
    (error) => error.status === 401,
  );
});

test('logout checks origin and invalidates only the matching refresh hash', async (t) => {
  const user = {
    id: 'logout-session-test',
    tokenVersion: 3,
    customerRefreshTokenHash: createHash('sha256').update('customer-token').digest('hex'),
    customerRefreshTokenExpiresAt: new Date(Date.now() + 60_000),
    staffRefreshTokenHash: createHash('sha256').update('staff-token').digest('hex'),
    staffRefreshTokenExpiresAt: new Date(Date.now() + 60_000),
    async save() {},
  };
  t.mock.method(User, 'findOne', async (filter) => (
    (filter.customerRefreshTokenHash
      && filter.customerRefreshTokenHash === user.customerRefreshTokenHash)
    || (filter.staffRefreshTokenHash
      && filter.staffRefreshTokenHash === user.staffRefreshTokenHash)
      ? user
      : null
  ));
  const response = responseRecorder();

  await logout({
    get: (name) => {
      if (name === 'origin') return new URL(config.clientUrl).origin;
      if (name === 'cookie') return 'shoestore_customer_refresh=customer-token';
      return undefined;
    },
  }, response);

  assert.equal(user.tokenVersion, 4);
  assert.equal(user.customerRefreshTokenHash, undefined);
  assert.equal(user.customerRefreshTokenExpiresAt, undefined);
  assert.ok(user.staffRefreshTokenHash);
  assert.ok(user.staffRefreshTokenExpiresAt);
  assert.equal(response.clearedCookie.name, 'shoestore_customer_refresh');

  await assert.rejects(
    staffLogout({
      get: (name) => {
        if (name === 'origin') return 'https://attacker.example';
        if (name === 'cookie') return 'shoestore_staff_refresh=staff-token';
        return undefined;
      },
    }, responseRecorder()),
    (error) => error.status === 403,
  );

  const staffResponse = responseRecorder();
  await staffLogout({
    get: (name) => {
      if (name === 'origin') return new URL(config.clientUrl).origin;
      if (name === 'cookie') return 'shoestore_staff_refresh=staff-token';
      return undefined;
    },
  }, staffResponse);
  assert.equal(user.tokenVersion, 5);
  assert.equal(user.staffRefreshTokenHash, undefined);
  assert.equal(user.staffRefreshTokenExpiresAt, undefined);
  assert.equal(staffResponse.clearedCookie.name, 'shoestore_staff_refresh');
});

test('forgot-password responds before account lookup and email delivery complete', async (t) => {
  let lookupFinished = false;
  let releaseLookup;
  let signalLookupStarted;
  let signalLookupFinished;
  const lookupBarrier = new Promise((resolve) => { releaseLookup = resolve; });
  const lookupStarted = new Promise((resolve) => { signalLookupStarted = resolve; });
  const lookupCompleted = new Promise((resolve) => { signalLookupFinished = resolve; });
  t.mock.method(User, 'findOne', async () => {
    signalLookupStarted();
    await lookupBarrier;
    lookupFinished = true;
    signalLookupFinished();
    return null;
  });
  const response = responseRecorder();

  await forgotPassword({ body: { email: 'customer@example.com' } }, response);

  assert.deepEqual(response.body.data, {});
  await lookupStarted;
  assert.equal(lookupFinished, false);
  releaseLookup();
  await lookupCompleted;
  assert.equal(lookupFinished, true);
});
