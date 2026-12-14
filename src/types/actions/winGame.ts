import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const WinGameActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('winGame'),
  winner: z.enum(['self', 'opponent']),
});

export type WinGameAction = z.infer<typeof WinGameActionSchema>;
