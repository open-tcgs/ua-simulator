import { z } from 'zod';
import { DynamicCountBaseShape } from './base';

export const SourceLineMovesThisTurnCountSchema = z.strictObject({
  ...DynamicCountBaseShape,
  source: z.literal('sourceLineMovesThisTurn'),
});
