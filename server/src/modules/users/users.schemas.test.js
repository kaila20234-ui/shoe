import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminCreateSchema } from './users.schemas.js';

test('new staff accounts require a 12 to 128 character password', () => {
  const account = { name: 'Admin', email: 'admin@example.com' };
  assert.equal(adminCreateSchema.safeParse({ ...account, password: 'staff-pass-123' }).success, true);
  assert.equal(adminCreateSchema.safeParse({ ...account, password: 'short-pass' }).success, false);
  assert.equal(adminCreateSchema.safeParse({ ...account, password: 'p'.repeat(129) }).success, false);
});
