import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateEnvironment } from './env.js';

const validEnvironment = {
  JWT_SECRET: 'a'.repeat(32),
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
