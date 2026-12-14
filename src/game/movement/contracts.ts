import type { CardInstanceId, CardsUnder } from '../../types/card/publicTypes';
import type { CardAbility } from '../../types/actions/publicTypes';
import type { LineMoveAction } from '../../types/actions/families';
import type { SidelinedEvent } from '../../types/gameEvent/sidelined';
import type { UnderCardMovement } from '../../types/gameEvent/underCardMovement';
import type { CardVisibility } from '../../types/card/visibility';
import type { MovedToZoneEvent } from '../../types/gameEvent/movedToZone';
import type { FieldZone } from '../../types/gameState/field';
import type { DeckEdge } from '../../types/primitives/deckEdge';
import type { ActionZones } from '../../types/primitives/concepts';
import type { ZoneChangeCause } from '../../types/primitives/zoneChangeCause';
import type { CardInstance } from '../atoms/runtimeCard';
import type { ResolutionResult, ResolverContext } from '../effectResolver/types';

/** The controller and indexed container are observed together before movement. */
export type CardLocation = Readonly<{
  zone: string;
  playerId: string;
  index: number;
  parentCardId?: CardInstanceId;
}>;

export type MovementDestination =
  | { zone: Exclude<FieldZone, 'deck'> | 'otherLine' | 'none'; visibility?: CardVisibility }
  | { zone: 'deck'; position?: 'top' | 'bottom'; faceUpTop?: boolean };

export type MovementRequest = Readonly<{
  cardId: CardInstanceId;
  destination: MovementDestination;
  expectedSource?: CardLocation & { zone: FieldZone };
  sourceCardId?: CardInstanceId;
  cause?: ZoneChangeCause;
  context?: ResolverContext;
}>;

export type AttachmentRequest = Readonly<{
  cardId: CardInstanceId;
  hostId: CardInstanceId;
  visibility?: CardVisibility;
  position?: 'top' | 'bottom';
  faceUpTop?: boolean;
  cause?: ZoneChangeCause;
  context?: ResolverContext;
}>;

export type RaidBaseDetachmentRequest = Readonly<{
  cardId: CardInstanceId;
  hostId: CardInstanceId;
  destinationZone: ActionZones;
  sourceCardId: CardInstanceId;
  moveLocation?: 'top' | 'bottom';
  visibility?: CardVisibility;
  context?: ResolverContext;
}>;

/** Initial lifecycle input for #876. Read prior values from the ordinary movement event. */
export type CommittedMovement = Readonly<{
  from: CardLocation;
  requestedZone: string;
  actualZone: string;
  event: Readonly<MovedToZoneEvent>;
}>;

/** Prior facts captured by the movement owner before topology or visibility is lost. */
export type MovementPreviousState = {
  sidelinedCardSnapshot?: SidelinedEvent['cardSnapshot'];
  underCardMovement?: UnderCardMovement;
  isRaided?: boolean;
  raidBaseCardId?: string;
  raidBaseAbilities?: CardAbility[];
  privateUnderCardIds?: string[];
  cardsUnder?: CardsUnder[];
};

/** Synchronous lifecycle input. The event is the recorded authoritative transition. */
export type MovementLifecycleInput = Readonly<{
  event: CommittedMovement['event'];
  previousState?: Readonly<MovementPreviousState>;
  sourceCardId?: CardInstanceId;
  ctx?: ResolverContext;
  sidelineEntryAbilityIds?: string[];
  placedInSideline?: boolean;
  orderWithUnderCardDeparture?: boolean;
}>;

export type MovementResult =
  | { kind: 'moved'; movement: CommittedMovement }
  | { kind: 'prevented' }
  | { kind: 'noOp' }
  | { kind: 'invalid'; reason: 'missingCard' | 'staleSource' | 'invalidAttachment' }
  | { kind: 'pending'; resolution: ResolutionResult };

export type SwapRequest = Readonly<{
  cardIds: readonly [CardInstanceId, CardInstanceId];
  cause: ZoneChangeCause;
  context?: ResolverContext;
  bufferTriggers?: boolean;
  lineMove?: { action: LineMoveAction; playerId: string };
}>;

type SwappedCard = Readonly<{
  cardId: CardInstanceId;
  from: CardLocation;
  to: CardLocation;
  event?: Readonly<MovedToZoneEvent>;
}>;

export type SwapResult =
  | { kind: 'invalid' }
  | { kind: 'swapped'; cards: readonly [SwappedCard, SwappedCard]; resolution?: ResolutionResult };

export type PlayPlacementRequest = Readonly<{
  cardId: CardInstanceId;
  playerId: string;
  destination: 'frontLine' | 'energyLine';
  playMode: 'normal' | 'effect';
  cause?: ZoneChangeCause;
}>;

export type PlayPlacementResult =
  | { kind: 'readyToFinalize'; card: CardInstance; sourceZone: string }
  | { kind: 'pending'; resolution: ResolutionResult }
  | { kind: 'unavailable' };

export type PlayStagingRequest = Readonly<{
  cardId: CardInstanceId;
  playerId: string;
  cause?: ZoneChangeCause;
}>;

export type PlayStagingResult =
  | { kind: 'staged'; card: CardInstance; sourceZone: string }
  | { kind: 'unavailable' };

export type ResolutionTransferRequest = Readonly<{
  cardId: CardInstanceId;
  destinationZone: string;
  sourceCardId?: CardInstanceId;
  cause?: ZoneChangeCause;
}>;

export type WindowExtractionRequest = Readonly<{
  playerId: string;
  sourceZone: 'deck' | 'life';
  count: number | 'all';
  sourceEdge?: DeckEdge;
}>;

export type WindowPlayStagingRequest =
  | Readonly<{ destination: 'resolution'; card: CardInstance }>
  | Readonly<{ destination: 'hand'; card: CardInstance; playerId: string }>;

export type WindowPlacementRequest = Readonly<{
  playerId: string;
  card: CardInstance;
  destination: string;
  sourceCardId?: CardInstanceId;
  destinationCardId?: CardInstanceId;
  suppressHandReveal?: boolean;
  sourceZone?: 'deck' | 'life';
  sourcePlayerId?: string;
}>;

export type WindowBatchRequest = Readonly<
  Omit<WindowPlacementRequest, 'card'> & {
    cards: CardInstance[];
    originalCardIds: string[];
    sourceEdge?: DeckEdge;
  }
>;

export type WindowBucketRequest = WindowBatchRequest & Readonly<{ faceUpTopCard: boolean }>;

export type BattleDefeatRequest = Readonly<{
  cardId: CardInstanceId;
  destination: 'energyLine' | 'removal' | 'sidelined' | 'hand' | 'deck';
  replacementSourceId?: CardInstanceId;
  context: ResolverContext;
}>;

export type LifeDamageSelection =
  | Readonly<{ kind: 'count'; count: number }>
  | Readonly<{ kind: 'indices'; indices: readonly number[] }>;

export type DrawTransferRequest = Readonly<{
  destination: 'hand' | 'life';
  requestedCount: number;
  sourceEdge?: DeckEdge;
}>;

export type DrawTransferResult = Readonly<{
  count: number;
  lastDrawn?: Readonly<{ cardId: CardInstanceId; sourceVisibility?: CardVisibility }>;
}>;
