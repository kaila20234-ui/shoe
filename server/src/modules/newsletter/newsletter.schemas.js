import { z } from 'zod';

const emailSchema = z.string().trim().email().max(254).transform((email) => email.toLowerCase());

export const newsletterSubscribeSchema = z.object({
  email: emailSchema,
});

export const newsletterSubscriberQuerySchema = z.object({
  page: z.coerce.number().int().positive().max(100000).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  q: z.string().trim().max(254).optional(),
});
