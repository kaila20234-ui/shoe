import { z } from 'zod';
import { addressIdSchema, objectIdSchema } from '../../utils/validationSchemas.js';

const shippingAddressSchema = z.object({
  recipient: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(40),
  street: z.string().trim().min(1).max(200),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  landmark: z.string().trim().max(200).optional(),
});

const guestDetailsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
});

const checkoutItemSchema = z.object({
  productId: objectIdSchema,
  sku: z.string().trim().min(1).max(80),
  quantity: z.number().int().min(1).max(100),
});

export const checkoutSchema = z.object({
  addressId: addressIdSchema.optional(),
  shippingAddress: shippingAddressSchema.optional(),
  guestDetails: guestDetailsSchema.optional(),
  items: z.array(checkoutItemSchema).min(1).max(50).optional(),
  deliveryZoneId: objectIdSchema,
  paymentMethod: z.enum(['paystack', 'pay_on_delivery']),
  discountCode: z.string().trim().min(1).max(40).transform((value) => value.toUpperCase()).optional(),
}).refine((value) => value.addressId || value.shippingAddress, {
  path: ['shippingAddress'],
  message: 'Provide a saved address or a shipping address',
});
