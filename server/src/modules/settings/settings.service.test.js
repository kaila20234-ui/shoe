import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StoreSettings } from '../../models/index.js';
import { getPublicSettings, updateAdminSettings } from './settings.service.js';

test('public settings expose storefront preferences without sensitive or database fields', async (t) => {
  const record = {
    _id: 'store',
    __v: 2,
    storeName: 'Walk Well',
    supportEmail: 'help@example.com',
    supportPhone: '+2348000000000',
    supportAddress: 'Lagos',
    paystackEnabled: false,
    payOnDeliveryEnabled: true,
    newsletterEnabled: false,
    customerRegistrationEnabled: false,
    smtpPassword: 'never expose this',
  };
  t.mock.method(StoreSettings, 'findById', () => ({
    lean: async () => record,
  }));

  const settings = await getPublicSettings();

  assert.deepEqual(settings, {
    storeName: 'Walk Well',
    supportEmail: 'help@example.com',
    supportPhone: '+2348000000000',
    supportAddress: 'Lagos',
    paystackEnabled: false,
    payOnDeliveryEnabled: true,
    newsletterEnabled: false,
    customerRegistrationEnabled: false,
    payments: { paystack: false, payOnDelivery: true },
  });
});

test('public settings use safe defaults before the first admin save', async (t) => {
  t.mock.method(StoreSettings, 'findById', () => ({
    lean: async () => null,
  }));

  const settings = await getPublicSettings();

  assert.equal(settings.storeName, 'SHOE STORE');
  assert.equal(settings.payments.paystack, true);
  assert.equal(settings.payments.payOnDelivery, true);
  assert.equal(settings.newsletterEnabled, true);
  assert.equal(settings.customerRegistrationEnabled, true);
});

test('admin setting updates are limited to the requested patch', async (t) => {
  const updated = { storeName: 'Walk Well', customerRegistrationEnabled: false };
  const update = t.mock.method(StoreSettings, 'findByIdAndUpdate', async (...args) => {
    assert.equal(args[0], 'store');
    assert.deepEqual(args[1], { $set: { storeName: 'Walk Well', customerRegistrationEnabled: false } });
    assert.equal(args[2].runValidators, true);
    return updated;
  });

  const result = await updateAdminSettings({ storeName: 'Walk Well', customerRegistrationEnabled: false });

  assert.equal(update.mock.callCount(), 1);
  assert.equal(result, updated);
});
