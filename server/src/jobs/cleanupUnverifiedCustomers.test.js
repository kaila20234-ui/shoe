import assert from 'node:assert/strict';
import { test } from 'node:test';
import { User } from '../models/index.js';
import { deleteExpiredUnverifiedCustomers } from './cleanupUnverifiedCustomers.js';

test('cleanup deletes only customers with expired email verification', async (t) => {
  const now = new Date('2026-12-06T12:00:00.000Z');
  const deleteMany = t.mock.method(User, 'deleteMany', async () => ({ deletedCount: 2 }));

  const deletedCount = await deleteExpiredUnverifiedCustomers(now);

  assert.equal(deletedCount, 2);
  assert.deepEqual(deleteMany.mock.calls[0].arguments[0], {
    role: 'customer',
    emailVerified: false,
    emailVerificationExpiresAt: { $lte: now },
  });
});
