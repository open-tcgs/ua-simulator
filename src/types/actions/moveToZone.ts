import { z } from 'zod';
import { SidelineInsteadSchema, validateTargetReplacement } from './conditionalTargetEffect';
import { ActionZonesSchema } from '../primitives';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { ConditionalRestrictionsSchema } from '../rules/conditions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema, TriggeringCardActionTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, SavedResultTargetShape } from './base';

export const MoveToZoneActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('moveToZone'),
  replaceIf: z.lazy(() => SidelineInsteadSchema).optional(),
  target: z.union([NonCausalEffectTargetSchema, TriggeringCardActionTargetSchema]),
  destinationZone: ActionZonesSchema,
  simultaneous: z.literal(true).optional(),
  /** Add the ability source to a nonempty batch after selecting the other movers. */
  includeSource: z.literal(true).optional(),
  destinationCardId: z.string().optional(),
  saveRaidBaseAs: z.string().trim().min(1).optional(),
  saveResultAs: z.string().trim().min(1).optional(),
  /**
   * Records cards placed into removal to make room on a full line for this
   * move (the field-overflow replacement), so later actions can read whether
   * the move displaced anything.
   */
  saveDisplacedResultAs: z.string().trim().min(1).optional(),
  count: z.union([z.number(), z.literal('all')]).optional(),
  minSelection: z.number().int().nonnegative().optional(),
  maxSelection: z.number().int().nonnegative().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  sourceZone: z.literal('under').optional(),
  parentRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  detachBase: z.boolean().optional(),
  conditionalRestrictions: z.lazy(() => ConditionalRestrictionsSchema).optional(),
  duration: EffectDurationSchema.optional(),
  moveLocation: z.enum(['top', 'bottom']).optional(),
  remainingCardsPosition: z.enum(['top', 'bottom', 'sidelined']).optional(),
  faceUpOnTop: z.boolean().optional(),
}).superRefine((action, context) => {
  validateTargetReplacement(action, context);
  const { destinationZone, destinationCardId, moveLocation, remainingCardsPosition, faceUpOnTop } =
    action;
  const reject = (path: string, message: string) =>
    context.addIssue({ code: 'custom', path: [path], message });
  if (
    action.saveRaidBaseAs &&
    (destinationZone !== 'sidelined' ||
      action.sourceZone === 'under' ||
      action.saveRaidBaseAs === action.saveResultAs)
  ) {
    reject('saveRaidBaseAs', 'A field departure to the sideline requires a distinct Raid base key');
  }
  if (
    action.simultaneous &&
    (destinationZone !== 'otherLine' ||
      action.target !== 'choice' ||
      action.restrictions?.targetField !== 'self' ||
      action.saveResultAs !== undefined ||
      action.saveDisplacedResultAs !== undefined)
  ) {
    reject(
      'simultaneous',
      'Simultaneous line movement requires a choice of cards moving to their other line',
    );
  }
  if (action.includeSource) {
    const changesPickerOwnershipOrSource = action.conditionalRestrictions?.some(
      ({ restrictions }) =>
        restrictions.excludeSource === false ||
        (restrictions.targetField !== undefined && restrictions.targetField !== 'self'),
    );
    if (
      !action.simultaneous ||
      !action.restrictions?.excludeSource ||
      changesPickerOwnershipOrSource
    ) {
      reject(
        'includeSource',
        'Including the source requires a simultaneous own-field choice that excludes it',
      );
    }
  }
  if (destinationZone === 'none') reject('destinationZone', 'Movement requires a destination');
  if (destinationCardId !== undefined && destinationZone !== 'under') {
    reject('destinationCardId', 'Only an under-card destination accepts a host');
  }
  if (
    moveLocation &&
    destinationZone !== 'deck' &&
    !(destinationZone === 'life' && moveLocation === 'top')
  ) {
    reject('moveLocation', 'Only a deck or the top of life accepts ordering');
  }
  if (
    remainingCardsPosition &&
    (destinationZone !== 'deck' || remainingCardsPosition === 'sidelined')
  ) {
    reject('remainingCardsPosition', 'Only a deck accepts top or bottom ordering');
  }
  if (
    faceUpOnTop &&
    (!['deck', 'life'].includes(destinationZone) ||
      (moveLocation ?? remainingCardsPosition) === 'bottom')
  )
    reject('faceUpOnTop', 'A face-up placement requires the top of deck or life');
  if (
    action.saveDisplacedResultAs &&
    !['frontLine', 'energyLine', 'otherLine'].includes(destinationZone)
  )
    reject('saveDisplacedResultAs', 'Only a Front or Energy Line move can displace a card');
  if (action.sourceZone === 'under') {
    if (!['self', 'lastChosen', 'choice', 'opponentChoice'].includes(action.target)) {
      context.addIssue({
        code: 'custom',
        path: ['target'],
        message: 'Choose an under-card or identify its host',
      });
    }
    if (action.destinationZone === 'otherLine') {
      context.addIssue({
        code: 'custom',
        path: ['destinationZone'],
        message: 'An under-card move needs a concrete destination',
      });
    }
    if (
      action.parentRestrictions &&
      action.target !== 'choice' &&
      action.target !== 'opponentChoice'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['parentRestrictions'],
        message: 'A host filter requires an interactive under-card selection',
      });
    }
  } else if (
    action.parentRestrictions ||
    action.detachBase !== undefined ||
    action.count === 'all'
  ) {
    context.addIssue({
      code: 'custom',
      path: ['sourceZone'],
      message: 'Under-card movement fields require sourceZone: under',
    });
  }
});

export type MoveToZoneAction = z.infer<typeof MoveToZoneActionSchema>;
