import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';
import { CardColorSchema } from '../card/properties';

export const BpRangeModifierScopeSchema = shapedObject({
  sourceKind: z.enum(['colorTrigger', 'trigger', 'ability']).optional(),
  sourceColor: CardColorSchema.optional(),
  rangeTargetField: z.enum(['self', 'opponent']).optional(),
});
export type BpRangeModifierScope = z.infer<typeof BpRangeModifierScopeSchema>;

export const ModifyBpRangeActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('modifyBpRange'),
  amount: z.number(),
  scope: BpRangeModifierScopeSchema.optional(),
});

export type ModifyBpRangeAction = z.infer<typeof ModifyBpRangeActionSchema>;
