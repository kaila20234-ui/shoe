import { z } from 'zod';

export const zoneSchema = z.object({
  name: z.string().trim().min(1).max(100),
  states: z.array(z.string().trim().min(1).max(100)).min(1).max(50),
  fee: z.number().int().min(0),
  estimatedDays: z.string().trim().min(1).max(40),
  isActive: z.boolean().optional(),
});
