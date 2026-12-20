import assert from 'node:assert/strict';
import { test } from 'node:test';
import ApiError from '../../utils/ApiError.js';
import {
  assertPasswordLength,
  assertPasswordNotPwned,
  hashPassword,
  verifyPassword,
} from './passwords.js';

test('password policy caps customer passwords and requires twelve characters for staff', () => {
  assert.doesNotThrow(() => assertPasswordLength('c'.repeat(128), 'customer'));
  assert.throws(() => assertPasswordLength('c'.repeat(129), 'customer'), ApiError);
  assert.throws(() => assertPasswordLength('staff-pass', 'admin'), ApiError);
  assert.doesNotThrow(() => assertPasswordLength('staff-pass-123', 'owner'));
});

test('password hashing protects passwords beyond bcrypt 72-byte input limit', async () => {
  const password = 'p'.repeat(128);
  const hash = await hashPassword(password);

  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword(`${password}x`, hash), false);
});

test('HIBP lookup sends only the five-character SHA-1 prefix and rejects breached passwords', async (t) => {
  let requestUrl;
  let requestOptions;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return {
      ok: true,
      async text() {
        return '1E4C9B93F3F0682250B6CF8331B7EE68FD8:1\r\n';
      },
    };
  });

  await assert.rejects(assertPasswordNotPwned('password'), (error) => (
    error.status === 400 && /known data breaches/i.test(error.message)
  ));
  assert.equal(requestUrl, 'https://api.pwnedpasswords.com/range/5BAA6');
  assert.equal(requestOptions.headers['Add-Padding'], 'true');
  assert.equal(requestOptions.body, undefined);
});

test('HIBP failures fail closed instead of silently accepting a new password', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('network unavailable'); });
  t.mock.method(console, 'error', () => {});

  await assert.rejects(
    assertPasswordNotPwned('a-unique-password'),
    (error) => error.status === 503 && /password safety check is unavailable/i.test(error.message),
  );
});
