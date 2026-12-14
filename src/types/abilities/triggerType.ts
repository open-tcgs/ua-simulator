import { z } from 'zod';

export const TriggerTypeSchema = z.enum([
  'get',
  'draw',
  'active',
  'final',
  'special',
  'color',
  'raid',
]);

export type TriggerType = z.infer<typeof TriggerTypeSchema>;
