import assert from 'node:assert/strict';
import { test } from 'node:test';
import { User } from '../../models/index.js';
import { registerSchema, updateProfileSchema } from './auth.schemas.js';

test('registration allows an optional phone number and normalizes it when provided', () => {
  const base = { name: 'Customer', email: 'customer@example.com', password: 'password123' };
  assert.equal(registerSchema.parse(base).phone, undefined);
  assert.equal(registerSchema.parse({ ...base, phone: '0803 123 4567' }).phone, '+2348031234567');
  assert.equal(registerSchema.parse({ ...base, phone: '2348031234567' }).phone, '+2348031234567');
  assert.equal(registerSchema.parse({ ...base, phone: '+234 (0) 803 123 4567' }).phone, '+2348031234567');
});

test('profile phone updates normalize provided numbers and allow clearing them', () => {
  assert.equal(updateProfileSchema.parse({ phone: '0803-123-4567' }).phone, '+2348031234567');
  assert.equal(updateProfileSchema.parse({ phone: '' }).phone, '');
});

test('new customer passwords are capped at 128 characters', () => {
  const base = { name: 'Customer', email: 'customer@example.com' };
  assert.equal(registerSchema.safeParse({ ...base, password: 'p'.repeat(128) }).success, true);
  assert.equal(registerSchema.safeParse({ ...base, password: 'p'.repeat(129) }).success, false);
});

test('email remains unique and existing accounts default to verified', () => {
  assert.equal(User.schema.path('email').options.unique, true);
  assert.equal(User.schema.path('phone').options.unique, undefined);
  assert.equal(User.schema.path('emailVerified').defaultValue, true);
});
