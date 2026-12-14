import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CardVisibilitySchema } from '../card/visibility';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';
import { DestinationTargetSchema } from './deckWindow';

const PlaceUnderShape = {
  ...CanonicalActionBaseShape,
  target: NonCausalEffectTargetSchema.optional(),
  sourceTarget: z.literal('self').optional(),
  count: z.number().optional(),
  sourceRestrictions: z.lazy(() => CardRestrictionsSchema),
  parentRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  destinationRestrictions: z.lazy(() => CardRestrictionsSchema),
  destinationTarget: z.lazy(() => DestinationTargetSchema).optional(),
  visibility: CardVisibilitySchema.optional(),
  markDestinationRaided: z.boolean().optional(),
  transferMode: z.literal('privateGroup').optional(),
  saveResultAs: z.string().trim().min(1).optional(),
} satisfies z.ZodRawShape;

const PlaceUnderFieldsSchema = shapedObject({
  ...PlaceUnderShape,
  type: z.literal('placeUnder'),
});

function validatePrivateGroup(
  action: z.infer<typeof PlaceUnderFieldsSchema>,
  ctx: z.RefinementCtx,
) {
  if (action.transferMode !== 'privateGroup') return;
  if (action.sourceTarget || action.destinationTarget !== 'source') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'privateGroup requires a chosen host and source destination',
    });
  }
  if (action.target !== 'choice' && action.target !== 'opponentChoice') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'privateGroup requires an explicit host choice',
    });
  }
  if (action.visibility !== 'private' || action.markDestinationRaided || action.count !== 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'privateGroup requires private visibility, count 1, and no Raid marking',
    });
  }
}

export const PlaceUnderActionSchema = PlaceUnderFieldsSchema.superRefine((action, ctx) => {
  validatePrivateGroup(action, ctx);
  if (!action.parentRestrictions) return;

  const zones = action.sourceRestrictions.zones;
  if (
    zones?.length !== 1 ||
    zones[0] !== 'under' ||
    action.sourceTarget ||
    action.transferMode ||
    (action.target !== 'choice' && action.target !== 'opponentChoice')
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['parentRestrictions'],
      message: 'A source parent filter requires a choice of undercards',
    });
  }
});

export type PlaceUnderAction = z.infer<typeof PlaceUnderActionSchema>;
