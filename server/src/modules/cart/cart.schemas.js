import { z } from 'zod';
import { objectIdSchema } from '../../utils/validationSchemas.js';

export const cartItemSchema = z.object({
  productId: objectIdSchema,
  sku: z.string().trim().min(1).max(80),
  quantity: z.number().int().min(0),
});
