import { z } from 'zod';
import { AggregateCountSourceSchema } from '../../../abilities/counts';
import { FieldRequiredEnergySumSchema } from '../../../abilities/counts/zoneAggregate';
import { OperatorSchema } from '../../../primitives';
import { shapedObject } from '../../../primitives';

export const AggregateCountConditionSchema = shapedObject({
  type: z.literal('aggregateCount'),
  operator: OperatorSchema,
  value: z.number(),
  sources: z.union([
    z.array(AggregateCountSourceSchema).min(1),
    z.array(FieldRequiredEnergySumSchema).length(1),
  ]),
});
