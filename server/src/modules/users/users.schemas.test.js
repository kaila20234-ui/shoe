import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressParamsSchema, addressSchema, adminCreateSchema } from './users.schemas.js';

test('new staff accounts require a 12 to 128 character password', () => {
  const account = { name: 'Admin', email: 'admin@example.com' };
  assert.equal(adminCreateSchema.safeParse({ ...account, password: 'staff-pass-123' }).success, true);
  assert.equal(adminCreateSchema.safeParse({ ...account, password: 'short-pass' }).success, false);
  assert.equal(adminCreateSchema.safeParse({ ...account, password: 'p'.repeat(129) }).success, false);
});

test('address parameters accept legacy ObjectIds and current UUIDs only', () => {
  assert.equal(addressParamsSchema.safeParse({ id: '507f1f77bcf86cd799439011' }).success, true);
  assert.equal(addressParamsSchema.safeParse({ id: '123e4567-e89b-42d3-a456-426614174000' }).success, true);
  assert.equal(addressParamsSchema.safeParse({ id: 'not-an-id' }).success, false);
});

test('address fields have explicit length limits', () => {
  const validAddress = {
    label: 'Home',
    recipient: 'Customer',
    phone: '+2348000000000',
    street: '1 Test Street',
    city: 'Lagos',
    state: 'Lagos',
  };
  assert.equal(addressSchema.safeParse(validAddress).success, true);
  assert.equal(addressSchema.safeParse({ ...validAddress, street: 'x'.repeat(201) }).success, false);
});
