import { z } from 'zod';

const optionalEmail = z.union([
  z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  z.literal(''),
]).optional();

export const storeSettingsPatchSchema = z.object({
  storeName: z.string().trim().min(1).max(100).optional(),
  supportEmail: optionalEmail,
  supportPhone: z.string().trim().max(40).optional(),
  supportAddress: z.string().trim().max(300).optional(),
  paystackEnabled: z.boolean().optional(),
  payOnDeliveryEnabled: z.boolean().optional(),
  newsletterEnabled: z.boolean().optional(),
  customerRegistrationEnabled: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one setting is required');
