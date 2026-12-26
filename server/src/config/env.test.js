import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { validateEnvironment } from './env.js';

const validEnvironment = {
  JWT_SECRET: randomBytes(32).toString('hex'),
  MONGODB_URI: 'mongodb://127.0.0.1:27017/shoe-store',
  PAYSTACK_SECRET_KEY: 'sk_test_local',
  PAYSTACK_PUBLIC_KEY: 'pk_test_local',
  PENDING_PAYMENT_EXPIRATION_MINUTES: '30',
  CLIENT_URL: 'https://store.example',
};

test('environment validation rejects JWT secrets shorter than 32 bytes', () => {
  assert.throws(
    () => validateEnvironment({ ...validEnvironment, JWT_SECRET: 'short-secret' }),
    /JWT_SECRET must be at least 32 bytes/i,
  );
  assert.doesNotThrow(() => validateEnvironment(validEnvironment));
});

test('production requires explicit proxy trust, TLS MongoDB, Redis, HTTPS, and live Paystack credentials', () => {
  const productionEnvironment = {
    ...validEnvironment,
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb+srv://db.example/shoe-store',
    PAYSTACK_SECRET_KEY: 'sk_live_example-placeholder',
    REDIS_URL: 'rediss://redis.example:6379',
    CLIENT_URL: 'https://store.example',
    SMTP_HOST: 'smtp.example',
    MAIL_FROM: 'Shoe Store <no-reply@example.com>',
    MFA_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    TRUST_PROXY: '1',
    CLOUDINARY_CLOUD_NAME: 'test-cloud',
    CLOUDINARY_API_KEY: 'test-key',
    CLOUDINARY_API_SECRET: 'test-secret',
    CRON_SECRET: randomBytes(32).toString('hex'),
  };
  assert.doesNotThrow(() => validateEnvironment(productionEnvironment));

  const invalidCases = [
    [{ JWT_SECRET: 'changeme'.padEnd(40, 'x') }, /JWT_SECRET/],
    [{ JWT_SECRET: 'a'.repeat(64) }, /JWT_SECRET/],
    [{ MONGODB_URI: 'mongodb://db.example/shoe-store' }, /MONGODB_URI must use TLS/],
    [{ REDIS_URL: '' }, /REDIS_URL/],
    [{ CLIENT_URL: 'http://store.example' }, /CLIENT_URL must use HTTPS/],
    [{ PAYSTACK_SECRET_KEY: 'sk_test_not-live' }, /PAYSTACK_SECRET_KEY must use a live/],
    [{ TRUST_PROXY: '' }, /TRUST_PROXY/],
    [{ CLOUDINARY_API_SECRET: '' }, /CLOUDINARY_API_SECRET/],
    [{ CRON_SECRET: '' }, /CRON_SECRET/],
  ];
  for (const [overrides, message] of invalidCases) {
    assert.throws(() => validateEnvironment({ ...productionEnvironment, ...overrides }), message);
  }
});

test('model asset allowlist accepts hostnames only', () => {
  assert.doesNotThrow(() => validateEnvironment({
    ...validEnvironment,
    MODEL_URL_ALLOWED_HOSTS: 'cdn.example,assets.example',
  }));
  for (const invalidHosts of ['*.example.com', 'cdn.example:8443', 'cdn.example/path']) {
    assert.throws(
      () => validateEnvironment({ ...validEnvironment, MODEL_URL_ALLOWED_HOSTS: invalidHosts }),
      /MODEL_URL_ALLOWED_HOSTS/i,
    );
  }
});
