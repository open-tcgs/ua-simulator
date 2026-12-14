import { z } from 'zod';
import { ApCostShape } from '../../abilities/cost/ap';
import { RestingCostShape } from '../../abilities/cost/resting';
import { SidelineSelfCostShape } from '../../abilities/cost/sidelineSelf';
import { SidelineCountCostShape } from '../../abilities/cost/sidelineCount';
import { RemoveFromSidelineToRemovalCostShape } from '../../abilities/cost/removeFromSidelineToRemoval';
import { PlaceFromHandToSidelineCostShape } from '../../abilities/cost/placeFromHandToSideline';
import { AbilityTimingSchema } from '../../abilities';
import { CardRestrictionsSchema } from '../restrictions';
import {
  ApPaymentSourceSchema,
  OperatorSchema,
  TurnPhaseSchema,
  ZonesSchema,
  ZoneAggregateAttributeSchema,
} from '../../primitives';

export const ConditionSourceScopeSchema = z.enum(['self']);
export const CONDITION_CHECK_PROPERTIES = [
  'power',
  'requiredEnergy',
  'effectiveRequiredEnergy',
  'lastChosen',
  'previousZone',
] as const;
export const ZONE_CHECK_PROPERTIES = [...CONDITION_CHECK_PROPERTIES, 'destinationZone'] as const;
export const RAID_CHECK_PROPERTIES = ['currentState', 'triggeringCardPreviousState'] as const;
export const CARDS_UNDER_COUNT_CHECK_PROPERTIES = [
  'currentState',
  'triggeringCardPreviousState',
] as const;
export const ConditionTargetFieldSchema = z.enum(['self', 'opponent', 'any']);
export const ConditionCheckPropertySchema = z.enum(CONDITION_CHECK_PROPERTIES);
export const ZoneCheckPropertySchema = z.enum(ZONE_CHECK_PROPERTIES);
export const ZoneCountFieldSchema = z.enum(['self', 'opponent']);
export const CombatPairParticipantMatchSchema = z.union([
  z.literal('source'),
  z.lazy(() => CardRestrictionsSchema),
]);

export const AbilityCostIncludesSchema = z
  .object({
    ...ApCostShape,
    ...RestingCostShape,
    ...SidelineSelfCostShape,
    ...SidelineCountCostShape,
    ...RemoveFromSidelineToRemovalCostShape,
    ...PlaceFromHandToSidelineCostShape,
  })
  .strict();

export const CountThresholdConditionShape = {
  operator: OperatorSchema,
  value: z.number(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  targetField: ConditionTargetFieldSchema.optional(),
};

export const HandCountConditionShape = {
  operator: OperatorSchema,
  value: z.union([z.number(), z.literal('opponent')]),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  targetField: ConditionTargetFieldSchema.optional(),
};

export {
  AbilityTimingSchema,
  ApPaymentSourceSchema,
  CardRestrictionsSchema,
  OperatorSchema,
  TurnPhaseSchema,
  ZoneAggregateAttributeSchema,
  ZonesSchema,
};
