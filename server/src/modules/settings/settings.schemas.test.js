import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storeSettingsPatchSchema } from './settings.schemas.js';

test('store settings validate emails, lengths and boolean values', () => {
  assert.deepEqual(
    storeSettingsPatchSchema.parse({
      supportEmail: ' Help@Example.COM ',
      newsletterEnabled: false,
    }),
    { supportEmail: 'help@example.com', newsletterEnabled: false },
  );
  assert.equal(storeSettingsPatchSchema.safeParse({ supportEmail: 'not-an-email' }).success, false);
  assert.equal(storeSettingsPatchSchema.safeParse({ customerRegistrationEnabled: 'false' }).success, false);
  assert.equal(storeSettingsPatchSchema.safeParse({}).success, false);
});
