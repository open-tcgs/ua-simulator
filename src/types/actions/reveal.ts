import { z } from 'zod';
import { ActionZonesSchema } from '../primitives';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { DynamicCountSchema } from '../abilities/counts';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

const departureBounds = z.strictObject({ minSelection: z.literal(0), maxSelection: z.literal(1) });

const privateReservation = z.looseObject({
  target: z.literal('opponentDecision'),
  sourceZone: z.literal('hand'),
  saveResultAs: z.string().trim().min(1),
  isPublic: z.literal(true).optional(),
  restrictions: z.strictObject({
    targetField: z.literal('opponent'),
    zones: z.tuple([z.literal('hand')]),
    minSelection: z.literal(1),
    maxSelection: z.literal(1),
  }),
  isInteractive: z.literal(true).optional(),
  count: z.never().optional(),
  dynamicCount: z.never().optional(),
  source: z.never().optional(),
  destinationZone: z.never().optional(),
  faceUpOnTop: z.never().optional(),
  targetGroup: z.never().optional(),
  validTargets: z.never().optional(),
  chosenTargets: z.never().optional(),
});

export const RevealActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('reveal'),
  count: z.number().optional(),
  dynamicCount: z.lazy(() => DynamicCountSchema).optional(),
  target: NonCausalEffectTargetSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  parentRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  sourceZone: z.enum(['deck', 'life', 'hand', 'under']).optional(),
  keepHidden: z.literal(1).optional(),
  source: z.literal('triggeringDeparture').optional(),
  destinationZone: ActionZonesSchema.optional(),
  isPublic: z.boolean().optional(),
  faceUpOnTop: z.boolean().optional(),
  saveResultAs: z.string().optional(),
})
  .superRefine((action, ctx) => {
    if (action.keepHidden && !privateReservation.safeParse(action).success) {
      ctx.addIssue({
        code: 'custom',
        path: ['keepHidden'],
        message:
          'The opposing hand owner must reserve exactly one private card and save the public remainder in place',
      });
    }
  })
  .superRefine((action, ctx) => {
    if (action.source === 'triggeringDeparture' && !isDepartureReveal(action)) {
      ctx.addIssue({
        code: 'custom',
        path: ['source'],
        message: 'Reveal the captured under-cards from a departure in place',
      });
    }
    if (!action.parentRestrictions) return;
    if (
      action.sourceZone !== 'under' ||
      (action.target !== 'choice' && action.target !== 'opponentChoice') ||
      (action.destinationZone &&
        action.destinationZone !== 'none' &&
        action.destinationZone !== 'under')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['parentRestrictions'],
        message: 'A reveal host filter requires an interactive reveal in place from under a card',
      });
    }
  });

export type RevealAction = z.infer<typeof RevealActionSchema>;

function isDepartureReveal(action: RevealAction): boolean {
  if (
    action.sourceZone !== 'under' ||
    action.dynamicCount ||
    action.parentRestrictions ||
    (action.destinationZone && action.destinationZone !== 'none')
  )
    return false;
  if (action.target === undefined) return action.count === undefined && !action.restrictions;
  return (
    action.target === 'choice' &&
    action.count === 1 &&
    action.isPublic !== false &&
    action.isInteractive !== false &&
    departureBounds.safeParse(action.restrictions).success
  );
}
