import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decryptMfaSecret,
  encryptMfaSecret,
  generateMfaSecret,
  verifyMfaCode,
} from './mfa.js';

test('staff TOTP secrets are encrypted at rest and decrypt for authentication', (t) => {
  const previousKey = process.env.MFA_ENCRYPTION_KEY;
  process.env.MFA_ENCRYPTION_KEY = 'test-key-with-at-least-thirty-two-bytes';
  t.after(() => {
    if (previousKey === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = previousKey;
  });

  const secret = generateMfaSecret();
  const encrypted = encryptMfaSecret(secret);

  assert.notEqual(encrypted, secret);
  assert.equal(decryptMfaSecret(encrypted), secret);
});

test('TOTP verifies RFC 6238 SHA-1 test vectors with a single-step clock skew', () => {
  const rfc6238Vector = ['GEZDGNBVGY3TQOJQ', 'GEZDGNBVGY3TQOJQ'].join('');

  assert.equal(verifyMfaCode(rfc6238Vector, '287082', 59_000), true);
  assert.equal(verifyMfaCode(rfc6238Vector, '000000', 59_000), false);
});
