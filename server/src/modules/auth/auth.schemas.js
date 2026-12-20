import { z } from 'zod';
import { normalizePhoneNumber } from '../../utils/phoneNumber.js';

const phoneSchema = z.string()
  .trim()
  .min(1)
  .transform(normalizePhoneNumber)
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Enter a valid phone number'));

const optionalPhoneSchema = z.union([phoneSchema, z.literal('')]).optional();
const emailSchema = z.string().trim().email().transform((value) => value.toLowerCase());

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: emailSchema,
  password: z.string().min(8).max(128),
  phone: optionalPhoneSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
  mfaCode: z.string().regex(/^\d{6}$/).optional(),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resendVerificationSchema = z.object({
  email: emailSchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/i),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8).max(128),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  phone: optionalPhoneSchema,
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});
