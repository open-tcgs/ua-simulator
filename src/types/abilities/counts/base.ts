import { z } from 'zod';
import { OperatorSchema } from '../../primitives';

export const DynamicCountBaseShape = {
  baseValue: z.number(),
  perCount: z.number(),
  countThreshold: z.object({ operator: OperatorSchema, value: z.number() }).optional(),
  groupSize: z.number().int().positive().optional(),
};
