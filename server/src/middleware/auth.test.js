import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { test } from 'node:test';
import { User } from '../models/index.js';
import { authenticate } from './auth.js';

const secret = 'auth-middleware-version-test-secret';

test('authenticate rejects access tokens issued before the account token version changed', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = secret;
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  t.mock.method(User, 'findById', async () => ({
    tokenVersion: 2,
    isActive: true,
    toJSON() {
      return { id: 'user-id', role: 'customer', isActive: true };
    },
  }));
  const token = jwt.sign({ sub: 'user-id', ver: 1 }, secret, { expiresIn: '1m' });
  let nextError;

  await authenticate({ get: () => `Bearer ${token}` }, {}, (error) => { nextError = error; });

  assert.equal(nextError.status, 401);
  assert.match(nextError.message, /revoked/i);
});
