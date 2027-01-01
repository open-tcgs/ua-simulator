import z from 'zod';
import type { RevealedCardReference } from '../gameEvent/reveal';
import { DeckEdgeSchema, type DeckEdge } from '../primitives/deckEdge';
import { createSelectionStatSumMaxSchema } from '../rules/restrictions/selectionStatSumMax';
import type { CardInstanceId, CardInstanceList } from '../card';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CardConditionSchema } from '../rules/conditions';
import { DynamicCountSchema } from '../abilities/counts';
import { CanonicalActionBaseShape } from './base';

export const LegacyDestinationTargetSchema = z.enum([
  'source',
  'self',
  'lastChosen',
  'lastMovedCard',
  'triggeringCard',
]);

/**
 * A resolution-scoped target retained by a previous interactive selection.
 * This intentionally remains separate from `lastChosen`, which always means
 * the most recent target selection.
 */
export const SavedResultDestinationTargetSchema = z
  .object({
    type: z.literal('savedResult'),
    resultKey: z.string().trim().min(1),
  })
  .strict();

export const AttachmentHostSchema = z.enum([
  ...LegacyDestinationTargetSchema.options,
  'causalSource',
]);

export const DestinationTargetSchema = z.union([
  AttachmentHostSchema,
  SavedResultDestinationTargetSchema,
]);

const DeckWindowDestinationSchema = z.union([
  LegacyDestinationTargetSchema,
  SavedResultDestinationTargetSchema,
]);

export const TopDeckVisibilitySchema = z.enum(['look', 'reveal']);
export const TopDeckOrderModeSchema = z.enum(['keep', 'chooseOrder']);
export const TopDeckDeckOwnerSchema = z.enum(['self', 'opponent']);
// Source zone for look windows. `deckOwner`/`deckOwnerId` name the owner of
// this zone (kept for compatibility; 'life' reuses the same owner plumbing).
export const TopDeckSourceZoneSchema = z.enum(['deck', 'life']);
export const DeckWindowDecisionOwnerSchema = z.enum(['resolvingPlayer', 'deckOwner']);
export const TopDeckDestinationSchema = z.enum([
  'top',
  'bottom',
  'hand',
  'sidelined',
  'frontLine',
  'energyLine',
  'removal',
  'under',
]);
// Remainder-only destinations. Life restore is scoped to the remainder path
// (placeRemainingLookedCards); moveLookedCards/playLookedCards intentionally
// cannot target life until a card needs it.
export const RemainderDestinationSchema = z.enum([
  'top',
  'bottom',
  'hand',
  'sidelined',
  'frontLine',
  'energyLine',
  'removal',
  'under',
  'life',
]);
export const TopDeckResultSourceSchema = z.enum([
  'selectedCount',
  'selectedCards',
  'remainingCards',
  'revealedCards',
  'topRevealedCard',
]);
const RelativePlayerSchema = TopDeckDeckOwnerSchema.optional();
const DeckWindowViewerSchema = z.enum(['self', 'opponent', 'deckOwner']).optional();

// Life targeting still uses real card IDs. Cross-player windows require a masked source.
export function supportsLookOwnership(action: {
  sourceZone?: TopDeckSourceZone;
  deckOwner?: TopDeckDeckOwner;
  viewer?: z.infer<typeof DeckWindowViewerSchema>;
  visibility?: TopDeckVisibility;
}) {
  if (action.viewer === 'deckOwner') {
    return (
      action.visibility === 'look' &&
      action.deckOwner === 'opponent' &&
      action.sourceZone !== 'life'
    );
  }
  return (
    action.sourceZone !== 'life' ||
    (action.deckOwner !== 'opponent' && action.viewer !== 'opponent')
  );
}

const LookAtTopDeckActionSchema = z
  .object({
    ...CanonicalActionBaseShape,
    type: z.literal('lookAtTopDeck'),
    lookId: z.string(),
    count: z.union([z.number(), z.literal('all'), z.lazy(() => DynamicCountSchema)]),
    conditionalCount: z
      .array(
        z
          .object({
            conditions: z.array(CardConditionSchema).optional(),
            count: z.union([z.number(), z.literal('all'), z.lazy(() => DynamicCountSchema)]),
          })
          .strict(),
      )
      .optional(),
    visibility: TopDeckVisibilitySchema,
    chooser: z.literal('opponentRandom').optional(),
    saveResultAs: z.string().trim().min(1).optional(),
    deckOwner: RelativePlayerSchema,
    // Self/opponent are relative to the resolver and grant viewing only.
    viewer: DeckWindowViewerSchema,
    sourceZone: TopDeckSourceZoneSchema.optional(),
    sourceEdge: DeckEdgeSchema.optional(),
  })
  .strict()
  .refine(
    (action) =>
      action.chooser
        ? !!action.saveResultAs &&
          action.visibility === 'look' &&
          action.deckOwner !== 'opponent' &&
          action.viewer !== 'opponent' &&
          action.sourceZone !== 'life'
        : action.saveResultAs === undefined,
    {
      path: ['chooser'],
      message: 'A random opponent pick requires a private look at your own deck and a saved result',
    },
  )
  .refine(supportsLookOwnership, {
    path: ['sourceZone'],
    message:
      'Life windows require the resolver as owner and viewer; deckOwner viewing requires a private opponent deck window',
  })
  .refine((action) => action.sourceZone !== 'life' || action.sourceEdge !== 'bottom', {
    path: ['sourceEdge'],
    message: 'Only deck windows can open from the bottom',
  });

const MoveLookedCardsActionSchema = z
  .object({
    ...CanonicalActionBaseShape,
    type: z.literal('moveLookedCards'),
    lookId: z.string(),
    destination: TopDeckDestinationSchema,
    selectionMin: z.number(),
    selectionMax: z.union([z.number(), z.literal('all')]),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    selectionStatSumMax: createSelectionStatSumMaxSchema().optional(),
    selectionSlots: z
      .tuple([z.lazy(() => CardRestrictionsSchema), z.lazy(() => CardRestrictionsSchema)])
      .optional(),
    orderMode: TopDeckOrderModeSchema.optional(),
    destinationTarget: DeckWindowDestinationSchema.optional(),
    destinationRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    // A private top-deck window publicly reveals selected cards moved to hand by
    // default. This opt-out is reserved for printed effects that explicitly
    // keep the selected card private.
    selectedVisibility: z.enum(['public', 'private']).optional(),
    decisionOwner: DeckWindowDecisionOwnerSchema.or(z.literal('opponentOfDeckOwner')).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.selectedVisibility !== undefined && value.destination !== 'hand') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'selectedVisibility is only valid when destination is hand',
        path: ['selectedVisibility'],
      });
    }

    const usesSavedDestination = typeof value.destinationTarget === 'object';
    if (usesSavedDestination && value.destination !== 'under') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'saved-result destination targets are only valid for under placement',
        path: ['destinationTarget'],
      });
    }
    if (usesSavedDestination && !value.destinationRestrictions) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'saved-result destination targets require destinationRestrictions',
        path: ['destinationRestrictions'],
      });
    }
    if (!usesSavedDestination && value.destinationRestrictions !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'destinationRestrictions require a saved-result destination target',
        path: ['destinationRestrictions'],
      });
    }
  });

const PlayLookedCardsActionSchema = z
  .object({
    ...CanonicalActionBaseShape,
    type: z.literal('playLookedCards'),
    lookId: z.string(),
    saveResultAs: z.string().trim().min(1).optional(),
    selectionMin: z.number().min(0).max(1),
    selectionMax: z.number().min(0).max(1),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    playState: z.enum(['active', 'resting']).optional(),
    raid: z.boolean().optional(),
    paySelectedCardCost: z.boolean().optional(),
    // Retain the selected instance through remainder placement, then offer the
    // controller the native play-or-hand disposition prompt.
    holdForDisposition: z.boolean().optional(),
    decisionOwner: DeckWindowDecisionOwnerSchema.optional(),
  })
  .strict()
  .refine((value) => value.selectionMax >= value.selectionMin, {
    message: 'selectionMax must be greater than or equal to selectionMin',
    path: ['selectionMax'],
  });

const PlaceRemainingLookedCardsActionSchema = z
  .object({
    ...CanonicalActionBaseShape,
    type: z.literal('placeRemainingLookedCards'),
    lookId: z.string(),
    destination: RemainderDestinationSchema,
    orderMode: TopDeckOrderModeSchema.optional(),
    decisionOwner: DeckWindowDecisionOwnerSchema.optional(),
    saveResultAs: z.string().optional(),
  })
  .strict();

const ChooseLookedCardsDestinationActionSchema = z
  .object({
    ...CanonicalActionBaseShape,
    type: z.literal('chooseLookedCardsDestination'),
    lookId: z.string(),
    choices: z.array(TopDeckDestinationSchema).min(2),
    selectedOnly: z.literal(true).optional(),
    orderMode: TopDeckOrderModeSchema.optional(),
    faceUpOnTop: z.boolean().optional(),
    decisionOwner: DeckWindowDecisionOwnerSchema.optional(),
    saveResultAs: z.string().optional(),
  })
  .strict();

const UseLookedCardsResultActionSchema = z
  .object({
    ...CanonicalActionBaseShape,
    type: z.literal('useLookedCardsResult'),
    lookId: z.string(),
    source: TopDeckResultSourceSchema,
  })
  .strict();

export const TopDeckActionSchema = z.discriminatedUnion('type', [
  LookAtTopDeckActionSchema,
  MoveLookedCardsActionSchema,
  PlayLookedCardsActionSchema,
  PlaceRemainingLookedCardsActionSchema,
  ChooseLookedCardsDestinationActionSchema,
  UseLookedCardsResultActionSchema,
]);

export type TopDeckVisibility = z.infer<typeof TopDeckVisibilitySchema>;
export type TopDeckOrderMode = z.infer<typeof TopDeckOrderModeSchema>;
export type TopDeckDeckOwner = z.infer<typeof TopDeckDeckOwnerSchema>;
export type DeckWindowDecisionOwner = z.infer<typeof DeckWindowDecisionOwnerSchema>;
export type TopDeckDestination = z.infer<typeof TopDeckDestinationSchema>;
export type TopDeckSourceZone = z.infer<typeof TopDeckSourceZoneSchema>;
export type RemainderDestination = z.infer<typeof RemainderDestinationSchema>;
export type TopDeckResultSource = z.infer<typeof TopDeckResultSourceSchema>;
export type DestinationTarget = z.infer<typeof DestinationTargetSchema>;
export type TopDeckAction = z.infer<typeof TopDeckActionSchema>;
export type LookAtTopDeckAction = z.infer<typeof LookAtTopDeckActionSchema>;
export type MoveLookedCardsAction = z.infer<typeof MoveLookedCardsActionSchema>;
export type PlayLookedCardsAction = z.infer<typeof PlayLookedCardsActionSchema>;
export type PlaceRemainingLookedCardsAction = z.infer<typeof PlaceRemainingLookedCardsActionSchema>;
export type ChooseLookedCardsDestinationAction = z.infer<
  typeof ChooseLookedCardsDestinationActionSchema
>;
export type UseLookedCardsResultAction = z.infer<typeof UseLookedCardsResultActionSchema>;

export const DeckWindowBucketKindSchema = z.enum(['selected', 'remaining', 'group']);

export type DeckWindowBucketKind = z.infer<typeof DeckWindowBucketKindSchema>;

export interface DeckWindowDestinationChoiceResult {
  chosenDestination: TopDeckDestination;
  cardIds: CardInstanceId[];
  orderMode?: TopDeckOrderMode;
}

export interface DeckWindowOrderedBucketResult {
  bucket: DeckWindowBucketKind;
  destination: TopDeckDestination | 'life';
  cardIds: CardInstanceId[];
  orderMode: TopDeckOrderMode;
  faceUpTopCard?: boolean;
}

export interface DeckWindowRevealResult {
  cardIds: CardInstanceId[];
  topCardId?: CardInstanceId;
  topCardReference?: RevealedCardReference;
  /** Owner's required energy for ordered comparisons within this reveal. */
  comparisonEnergy?: number;
  /** Matches this window to the public reveal events already recorded in turn history. */
  historyBatchId?: number;
}

export interface DeckWindowState {
  lookId: string;
  // This is resolved when the window opens. Decision submission never changes
  // which player's deck or destination zones own the retained cards.
  deckOwnerId?: string;
  /** Private viewer resolved at open time. Older windows belong to the resolver. */
  viewerId?: string;
  /** Owner authorized to submit decisions by viewer: deckOwner. */
  privateViewerId?: string;
  visibility: TopDeckVisibility;
  sourceZone: 'deck' | 'life';
  sourceEdge?: DeckEdge;
  cards: CardInstanceList;
  exposedCardIds: CardInstanceId[];
  selectedCards: CardInstanceList;
  selectedCardIds: CardInstanceId[];
  selectedCount: number;
  randomChooserId?: string;
  heldCardId?: CardInstanceId;
  heldActionIndex?: number;
  remainingCardIds: CardInstanceId[];
  revealResult?: DeckWindowRevealResult;
  destinationChoiceResult?: DeckWindowDestinationChoiceResult;
  orderedBucketResults: DeckWindowOrderedBucketResult[];
  // Marks the window complete once all non-moved cards have been placed into a
  // real destination and later actions should consume only the recorded result.
  isComplete?: boolean;
}
