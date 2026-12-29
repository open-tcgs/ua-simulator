import type { PlacementOwner, SuspendedMovement } from './activeResolution';
import type { CardInstanceId } from '../../card';
import type { DeckEdge } from '../../primitives/deckEdge';
import type { ZoneChangeCause } from '../../primitives/zoneChangeCause';
import type { ReplacementProvenance, ResolutionDecisionToken } from './resolutionDecision';
import type { PlayedCardEvent } from '../../gameEvent/playedCard';
import type { CapturedEffectRaid } from '../../actions/effectRaid';
import type { PlayCardAction } from '../../actions/playCard';
import type { TriggerContext } from '../../../game/effectResolver/types';

export interface PendingLineMovementBatch {
  cardIds: CardInstanceId[];
  playerId: string;
  removals: CardInstanceId[];
  /** Displaced cards whose owners accepted optional removal instead of the usual overflow redirect. */
  acceptedRemovalIds?: CardInstanceId[];
}

export interface PendingPlayCard {
  cardId: CardInstanceId;
  resting: boolean;
  playStateByLine?: PlayCardAction['playStateByLine'];
  playerId: string;
  playMode?: 'normal' | 'effect';
  /** A field-capacity decision can complete a move without playing the card. */
  lineMovementBatch?: PendingLineMovementBatch;
  /** The card has already entered and reduced the capacity of its line. */
  correctFrontLineCapacity?: true;
  energyReplacement?: import('./pendingMoveReplacement').PendingMoveReplacement;
  requiredMovement?: boolean;
  placementKind?: 'movement';
  /** Original top-level play intent, preserved when overflow rewrites playMode to effect. */
  originalPlayMode?: 'normal' | 'effect';
  targetZone?: 'frontLine' | 'energyLine';
  autoPlacement?: 'frontLine' | 'energyLine';
  fromZone?: string;
  /** Original source zone retained when an effect stages a card through another zone. */
  originalSourceZone?: string;
  /** Where a staged window card returns if its optional placement is abandoned. */
  lookedCardReturnEdge?: DeckEdge;
  /** Provenance captured when an effect queues a play; placement may happen later. */
  zoneChangeCause?: ZoneChangeCause;
  isRaid?: boolean;
  /** Closed mixed-entry action whose public mode is chosen at placement time. */
  entryMode?: 'playOrRaid';
  effectRaid?: CapturedEffectRaid;
  /** Cursor at which playCard queued this Raid placement. */
  raidProducerActionIndex?: number;
  ignoreEnergy?: boolean;
  ignoreAp?: boolean;
  destinationZoneAfterPlay?: string;
  paySelectedCardCost?: boolean;
  triggerOnPlayed?: boolean;
  savedResultKey?: string;
  saveResultAs?: string;
  savedResultOwner?: {
    correlationId?: string;
    sourceCardId?: CardInstanceId;
    abilityId?: string;
  };
  remainingCardIds?: CardInstanceId[];
  emptySlotsOnly?: true;
  /** When Played events collected while placing one group of non-Raid units. */
  onPlayedBatch?: TriggerContext[];
  /** Current legal field-line placements for this effect-play; never infer these in the UI. */
  validDestinations?: Array<'frontLine' | 'energyLine'>;
  /** Durable token for this pending placement decision. */
  resolutionDecision?: ResolutionDecisionToken;
  /** Present only when this effect-play came from a selected trigger substitution. */
  replacementProvenance?: ReplacementProvenance;
  apCostPaid?: number;
  handUse?: PlayedCardEvent['handUse'];
}

type SavedOwner<T extends PlacementOwner> = Omit<T, 'actionType'> & Partial<Pick<T, 'actionType'>>;

/** Storage representation only. Older saves omit the authored action type. */
export type SavedPlacement = PendingPlayCard & {
  readonly actionContinuation?: SavedOwner<PlacementOwner>;
  readonly fieldPlacementContinuation?: SavedOwner<SuspendedMovement> & {
    movementBatchId: string;
    sourceAbilityId?: string;
    movementCause?: ZoneChangeCause;
  };
};
