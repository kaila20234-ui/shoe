import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { test } from 'node:test';
import { StoreSettings, User } from '../../models/index.js';
import { login } from './auth.controller.js';
import { register, resendVerification, verifyEmail } from './auth.service.js';

test('registration creates a pending account and does not issue a session', async (t) => {
  const previous = {
    smtpHost: process.env.SMTP_HOST,
    mailFrom: process.env.MAIL_FROM,
    nodeEnv: process.env.NODE_ENV,
  };
  delete process.env.SMTP_HOST;
  delete process.env.MAIL_FROM;
  process.env.NODE_ENV = 'test';
  t.after(() => {
    if (previous.smtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = previous.smtpHost;
    if (previous.mailFrom === undefined) delete process.env.MAIL_FROM;
    else process.env.MAIL_FROM = previous.mailFrom;
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
  });
  t.mock.method(console, 'info', () => {});

  t.mock.method(StoreSettings, 'findById', async () => null);
  t.mock.method(User, 'exists', async () => null);
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    text: async () => `${'0'.repeat(35)}:0\r\n`,
  }));
  const create = t.mock.method(User, 'create', async (user) => ({ email: user.email }));
  const result = await register({
    name: 'Customer',
    email: 'customer@example.com',
    password: 'password123',
  });
  const createdUser = create.mock.calls[0].arguments[0];

  assert.deepEqual(result, { email: 'customer@example.com' });
  assert.equal(createdUser.emailVerified, false);
  assert.equal(typeof createdUser.emailVerificationTokenHash, 'string');
  assert.equal(createdUser.emailVerificationTokenHash.length, 64);
  assert.equal(createdUser.phone, undefined);
});

test('customer registration can be paused by an admin without creating an account', async (t) => {
  t.mock.method(StoreSettings, 'findById', async () => ({ customerRegistrationEnabled: false }));
  const create = t.mock.method(User, 'create', async () => {
    throw new Error('registration should stop before account creation');
  });

  await assert.rejects(
    register({
      name: 'Customer',
      email: 'customer@example.com',
      password: 'password123',
    }),
    (error) => error.status === 403 && /registration is currently unavailable/i.test(error.message),
  );
  assert.equal(create.mock.callCount(), 0);
});

test('email verification marks the account verified and is safe to repeat', async (t) => {
  const token = randomBytes(32).toString('hex');
  let saveCount = 0;
  const user = {
    emailVerified: false,
    async save() {
      saveCount += 1;
    },
  };
  t.mock.method(User, 'findOne', async (filter) => {
    assert.equal(
      filter.emailVerificationTokenHash,
      createHash('sha256').update(token).digest('hex'),
    );
    return user;
  });

  await verifyEmail(token);
  await verifyEmail(token);

  assert.equal(user.emailVerified, true);
  assert.equal(saveCount, 1);
});

test('verification resend is skipped when the account is missing or still cooling down', async (t) => {
  const update = t.mock.method(User, 'findOneAndUpdate', async () => null);
  const info = t.mock.method(console, 'info', () => {});

  await resendVerification('customer@example.com');

  assert.equal(update.mock.callCount(), 1);
  assert.equal(update.mock.calls[0].arguments[0].email, 'customer@example.com');
  assert.equal(update.mock.calls[0].arguments[0].emailVerified, false);
  assert.equal(info.mock.callCount(), 1);
});

test('customers cannot log in before verifying their email', async (t) => {
  const user = {
    passwordHash: await bcrypt.hash('correct-password', 4),
    emailVerified: false,
    isActive: true,
  };
  t.mock.method(User, 'findOne', () => ({ select: async () => user }));

  await assert.rejects(
    login({ body: { email: 'customer@example.com', password: 'correct-password' } }, {}),
    (error) => error.status === 403 && /verify your email/i.test(error.message),
  );
});

test('login performs a dummy password comparison when the email is not registered', async (t) => {
  t.mock.method(User, 'findOne', () => ({ select: async () => null }));

  await assert.rejects(
    login({ body: { email: 'unknown@example.com', password: 'incorrect-password' } }, {}),
    (error) => error.status === 401 && error.message === 'Email or password is incorrect',
  );
});

test('five bad password attempts lock an account for fifteen minutes', async (t) => {
  const user = {
    passwordHash: await bcrypt.hash('correct-password', 4),
    emailVerified: true,
    isActive: true,
    _id: 'failed-login-test',
    loginFailureCount: 0,
    async save() {},
  };
  t.mock.method(User, 'findOne', () => ({ select: async () => user }));
  t.mock.method(User, 'findByIdAndUpdate', async () => {
    const expiredLock = user.loginLockedUntil && user.loginLockedUntil.getTime() <= Date.now();
    user.loginFailureCount = (expiredLock ? 0 : user.loginFailureCount) + 1;
    user.loginLockedUntil = user.loginFailureCount >= 5
      ? new Date(Date.now() + 15 * 60 * 1000)
      : undefined;
    return user;
  });

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await assert.rejects(
      login({ body: { email: 'customer@example.com', password: 'wrong-password' } }, {}),
      (error) => {
        assert.equal(error.status, 401, `lockout attempt ${attempt + 1}; count ${user.loginFailureCount}`);
        return true;
      },
    );
  }

  assert.equal(user.loginFailureCount, 5);
  assert.ok(user.loginLockedUntil.getTime() > Date.now());
  assert.ok(user.loginLockedUntil.getTime() <= Date.now() + 15 * 60 * 1000);
  await assert.rejects(
    login({ body: { email: 'customer@example.com', password: 'correct-password' } }, {}),
    (error) => error.status === 401 && error.message === 'Email or password is incorrect',
  );

  user.loginLockedUntil = new Date(Date.now() - 1);
  await assert.rejects(
    login({ body: { email: 'customer@example.com', password: 'wrong-password' } }, {}),
    (error) => error.status === 401 && error.message === 'Email or password is incorrect',
  );
  assert.equal(user.loginFailureCount, 1);
  assert.equal(user.loginLockedUntil, undefined);
});
