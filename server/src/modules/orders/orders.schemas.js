import { z } from 'zod';
import { objectIdSchema } from '../../utils/validationSchemas.js';

export const orderListSchema = z.object({
  page: z.coerce.number().int().positive().max(100000).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

export const adminOrderQuerySchema = orderListSchema.extend({
  status: z.enum(['pending_payment', 'paid', 'packed', 'shipped', 'delivered', 'cancelled', 'refunded']).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  q: z.string().trim().max(120).optional(),
});

export const orderIdParamsSchema = z.object({ id: objectIdSchema });

export const statusChangeSchema = z.object({
  status: z.enum(['pending_payment', 'paid', 'packed', 'shipped', 'delivered', 'cancelled', 'refunded']),
  note: z.string().trim().max(1000).optional(),
});
