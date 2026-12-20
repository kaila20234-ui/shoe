import assert from 'node:assert/strict';
import { test } from 'node:test';
import { logger } from './logger.js';

test('logger redacts personal data, credentials, and token-like error text', (t) => {
  let output;
  t.mock.method(console, 'error', (...arguments_) => { output = arguments_; });

  logger.error('Failed for user@example.com', {
    email: 'user@example.com',
    authorization: 'Bearer sensitive-credential',
    cookie: 'refresh=sensitive-cookie',
    password: 'sensitive-password',
    details: 'token=reset-secret and Bearer abc.def.ghi',
    error: new Error('Failure for user@example.com?token=secret'),
  });

  const serialized = JSON.stringify(output);
  assert.doesNotMatch(serialized, /user@example\.com|sensitive-credential|sensitive-cookie|sensitive-password|reset-secret|abc\.def\.ghi/);
  assert.match(serialized, /\[REDACTED_EMAIL\]/);
  assert.match(serialized, /\[REDACTED\]/);
});
