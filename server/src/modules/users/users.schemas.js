import { z } from 'zod';
import { addressIdSchema, objectIdSchema } from '../../utils/validationSchemas.js';

const addressFieldsSchema = z.object({
  label: z.string().trim().min(1).max(60),
  recipient: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(40),
  street: z.string().trim().min(1).max(200),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  landmark: z.string().trim().max(200).optional(),
  isDefault: z.boolean().optional(),
});

export const addressSchema = addressFieldsSchema;
export const addressPatchSchema = addressFieldsSchema.partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const addressParamsSchema = z.object({ id: addressIdSchema });

export const customerListSchema = z.object({
  page: z.coerce.number().int().positive().max(100000).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  q: z.string().trim().max(120).optional(),
});

export const customerStatusSchema = z.object({ isActive: z.boolean() });
export const customerIdSchema = z.object({ id: objectIdSchema });

export const adminCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
});
