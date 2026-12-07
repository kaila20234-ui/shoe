import { StoreSettings } from '../../models/index.js';

const defaultSettings = {
  storeName: 'SHOE STORE',
  supportEmail: '',
  supportPhone: '',
  supportAddress: '',
  paystackEnabled: true,
  payOnDeliveryEnabled: true,
  newsletterEnabled: true,
  customerRegistrationEnabled: true,
};

export async function getAdminSettings() {
  return StoreSettings.findByIdAndUpdate(
    'store',
    { $setOnInsert: {} },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
}

export async function updateAdminSettings(patch) {
  return StoreSettings.findByIdAndUpdate(
    'store',
    { $set: patch },
    { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
  );
}

export async function getPublicSettings() {
  const settings = await StoreSettings.findById('store').lean();
  return {
    storeName: settings?.storeName ?? defaultSettings.storeName,
    supportEmail: settings?.supportEmail ?? defaultSettings.supportEmail,
    supportPhone: settings?.supportPhone ?? defaultSettings.supportPhone,
    supportAddress: settings?.supportAddress ?? defaultSettings.supportAddress,
    paystackEnabled: settings?.paystackEnabled ?? defaultSettings.paystackEnabled,
    payOnDeliveryEnabled: settings?.payOnDeliveryEnabled ?? defaultSettings.payOnDeliveryEnabled,
    newsletterEnabled: settings?.newsletterEnabled ?? defaultSettings.newsletterEnabled,
    customerRegistrationEnabled: settings?.customerRegistrationEnabled ?? defaultSettings.customerRegistrationEnabled,
    payments: {
      paystack: settings?.paystackEnabled ?? true,
      payOnDelivery: settings?.payOnDeliveryEnabled ?? true,
    },
  };
}
