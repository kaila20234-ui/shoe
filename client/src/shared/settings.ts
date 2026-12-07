import { useQuery } from '@tanstack/react-query';
import { api } from './api/client';

export interface PublicStoreSettings {
  storeName: string;
  supportEmail: string;
  supportPhone: string;
  supportAddress: string;
  paystackEnabled: boolean;
  payOnDeliveryEnabled: boolean;
  newsletterEnabled: boolean;
  customerRegistrationEnabled: boolean;
  payments: {
    paystack: boolean;
    payOnDelivery: boolean;
  };
}

export type AdminStoreSettings = Omit<PublicStoreSettings, 'payments'>;

export const publicStoreSettingsQueryKey = ['public-store-settings'] as const;

export function usePublicStoreSettings() {
  return useQuery({
    queryKey: publicStoreSettingsQueryKey,
    queryFn: async () => (await api.get<PublicStoreSettings>('/settings/public')).data,
  });
}
