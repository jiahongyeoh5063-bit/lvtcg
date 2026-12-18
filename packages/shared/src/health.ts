import { z } from 'zod';

export const dependencyStatusSchema = z.enum(['up', 'down', 'not_configured']);

export const readinessResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  checks: z.record(z.string(), dependencyStatusSchema),
});
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
