import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CARDS_UNDER_COUNT_CHECK_PROPERTIES, CountThresholdConditionShape } from '../shared';

export const CardsUnderCountConditionSchema = shapedObject({
  type: z.literal('cardsUnderCount'),
  ...CountThresholdConditionShape,
  checkProperty: z.enum(CARDS_UNDER_COUNT_CHECK_PROPERTIES).optional(),
});
