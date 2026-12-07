import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newsletterSubscribeSchema } from './newsletter.schemas.js';

test('newsletter signup trims and lowercases email addresses', () => {
  assert.deepEqual(
    newsletterSubscribeSchema.parse({ email: '  Shopper@Example.COM  ' }),
    { email: 'shopper@example.com' },
  );
});

test('newsletter signup rejects malformed email addresses', () => {
  assert.equal(newsletterSubscribeSchema.safeParse({ email: 'not-an-email' }).success, false);
});
