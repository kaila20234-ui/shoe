import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Expected a valid object ID');
export const objectIdParamsSchema = z.object({ id: objectIdSchema });
export const productIdParamsSchema = z.object({ productId: objectIdSchema });
export const addressIdSchema = z.union([objectIdSchema, z.string().uuid()]);
export const productIdOrSlugParamsSchema = z.object({
  id: z.string().max(160).regex(/^(?:[a-f\d]{24}|[a-z\d]+(?:-[a-z\d]+)*)$/i, 'Expected a valid product ID or slug'),
});
export const orderReferenceSchema = z.string().regex(/^SS-\d{8}-\d{5}$/, 'Expected a valid order reference');
