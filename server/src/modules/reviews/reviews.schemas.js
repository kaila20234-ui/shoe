import { z } from 'zod';
import { objectIdSchema } from '../../utils/validationSchemas.js';

export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(5000),
});

export const moderateReviewSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

export const reviewListQuerySchema = z.object({
  page: z.coerce.number().int().positive().max(100000).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

export const productReviewsParamsSchema = z.object({ id: objectIdSchema });
