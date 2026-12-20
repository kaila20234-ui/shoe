import { z } from 'zod';
import { orderReferenceSchema } from '../../utils/validationSchemas.js';

export const referenceSchema = z.object({ reference: orderReferenceSchema });
export const paymentReferenceParamsSchema = referenceSchema;
export const guestVerifySchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
}).strict();
