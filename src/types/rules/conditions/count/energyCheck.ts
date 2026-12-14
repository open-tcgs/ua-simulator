import { z } from 'zod';
import { CardColorSchema } from '../../../card/properties';
import { shapedObject } from '../../../primitives';
import { CountThresholdConditionShape } from '../shared';

export const EnergyCheckConditionSchema = shapedObject({
  type: z.literal('energyCheck'),
  ...CountThresholdConditionShape,
  color: CardColorSchema.optional(),
});
