import { cardStorage } from './cardStorage';
import type { MovedToZoneEvent } from '../../types/gameEvent/movedToZone';
import type { Field, FieldZone } from '../../types/gameState/field';
import type { GameState } from '../../types/gameState/state';
import type { ZoneChangeCause } from '../../types/primitives/zoneChangeCause';
import type { CardInstance } from '../atoms/runtimeCard';
import {
  createResolutionDecision,
  reviseResolutionDecision,
} from '../effectResolver/logic/resolutionDecision';
import { canMoveCardToZone } from '../effectResolver/queries/canMoveCardToZone';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import {
  getFrontLineLimit,
  getFrontLineLimitAfterPlacement,
} from '../effectResolver/queries/getFrontLineLimit';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import type { ResolutionResult } from '../effectResolver/types';
import { resolveTurnPhase } from '../turnPhase';
import { setCardVisibilityPublic } from '../visibility';

type FieldLine = 'frontLine' | 'energyLine';

export function isFieldLineZone(zone: string): zone is 'frontLine' | 'energyLine' {
  return zone === 'frontLine' || zone === 'energyLine';
}

export type FieldDisplacement = Readonly<{
  cardId: string;
  playerId: string;
  zone: FieldLine;
}>;

/** Storage-only field transfer used by play and hand cleanup. */
export function transferWithinField(
  field: Field,
  cardId: string,
  sourceZone: FieldZone,
  destinationZone: FieldZone,
): void {
  const cardIndex = field[sourceZone].findIndex((card) => card.gameCardId === cardId);
  if (cardIndex === -1) return;
  const [card] = cardStorage.remove(field[sourceZone], cardIndex, 1);
  if (destinationZone === 'frontLine' || destinationZone === 'energyLine') {
    card.visibility = 'public';
  }
  cardStorage.insert(field[destinationZone], [
    destinationZone === 'sidelined' || destinationZone === 'removal'
      ? setCardVisibilityPublic(card)
      : card,
  ]);
}

export function canPlaceFieldMovement(
  G: GameState,
  card: CardInstance,
  playerId: string,
  zone: FieldLine,
  cause?: ZoneChangeCause,
): boolean {
  const source = findCardContainer(G, card.gameCardId);
  return (
    !!source &&
    source.playerId === playerId &&
    source.zone !== zone &&
    canMoveCardToZone(G, card, source, zone, cause)
  );
}

export function fieldLineNeedsDisplacement(
  G: GameState,
  field: Field,
  zone: FieldLine,
  playerId: string,
  cardId: string,
  operation: 'play' | 'movement',
  entryRestForDuration?: number,
): boolean {
  const occupants = field[zone];
  const alreadyPresent =
    operation === 'movement' && occupants.some((card) => card?.gameCardId === cardId);
  const limit =
    zone === 'frontLine'
      ? getFrontLineLimitAfterPlacement(G, playerId, cardId, undefined, entryRestForDuration)
      : 4;
  return occupants.length - Number(alreadyPresent) >= limit;
}

export function openDeferredHandPlayOverflow(
  G: GameState,
  cardId: string,
  playerId: string,
  targetZone: FieldLine,
): ResolutionResult {
  G.pendingPlayCard = {
    cardId,
    playerId,
    playMode: 'normal',
    fromZone: 'hand',
    targetZone,
    resting: true,
    resolutionDecision: createResolutionDecision(),
  };
  return { status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement', playerId };
}

export function markPendingPlayNeedsReplacement(
  pending: NonNullable<GameState['pendingPlayCard']>,
  placement: FieldLine,
): 'NEEDS_REPLACEMENT' {
  pending.targetZone = placement;
  pending.resolutionDecision = reviseResolutionDecision(pending.resolutionDecision);
  return 'NEEDS_REPLACEMENT';
}

/** Recheck the line after each removal, since the chosen card may set the limit. */
export function requireFrontLineCapacityCorrection(
  G: GameState,
  playerId: string,
  sourceCardId: string,
): ResolutionResult | undefined {
  if (getPlayerField(G, playerId).frontLine.length <= getFrontLineLimit(G, playerId)) {
    return undefined;
  }
  G.pendingPlayCard = {
    cardId: sourceCardId,
    playerId,
    targetZone: 'frontLine',
    resting: false,
    requiredMovement: true,
    correctFrontLineCapacity: true,
    resolutionDecision: createResolutionDecision(),
  };
  return { status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement', playerId };
}

/** The resolver records any action-specific saved result before this event. */
export function recordFieldDisplacement(
  G: GameState,
  displacement: FieldDisplacement,
  zoneChangeCause: NonNullable<MovedToZoneEvent['zoneChangeCause']>,
): void {
  G.turnHistory.events.push({
    type: 'movedToZone',
    cardId: displacement.cardId,
    from: displacement.zone,
    to: 'removal',
    playerId: displacement.playerId,
    phase: resolveTurnPhase(G),
    zoneChangeCause,
  });
}

export function openFieldOverflow(
  G: GameState,
  cardId: string,
  finalToZone: FieldLine,
  source: { playerId: string; zone: string },
  zoneChangeCause?: ZoneChangeCause,
  originalPlayMode?: 'normal' | 'effect',
): ResolutionResult {
  const { playerId, zone: fromZone } = source;
  const existingPendingPlay = getExistingPendingPlayForOverflow(G, cardId, playerId);
  G.pendingPlayCard = buildOverflowPendingPlayCard(
    cardId,
    playerId,
    finalToZone,
    fromZone,
    zoneChangeCause,
    existingPendingPlay,
    originalPlayMode,
  );
  return { status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement', playerId };
}

function getExistingPendingPlayForOverflow(
  G: GameState,
  cardId: string,
  playerId: string,
): GameState['pendingPlayCard'] | undefined {
  if (G.pendingPlayCard?.cardId !== cardId) return undefined;
  if (G.pendingPlayCard.playerId !== playerId) return undefined;
  return G.pendingPlayCard;
}

function buildOverflowPendingPlayCard(
  cardId: string,
  playerId: string,
  targetZone: FieldLine,
  fromZone: string,
  zoneChangeCause: ZoneChangeCause | undefined,
  existingPendingPlay: GameState['pendingPlayCard'] | undefined,
  originalPlayMode?: 'normal' | 'effect',
): NonNullable<GameState['pendingPlayCard']> {
  const preservedPlayMode =
    originalPlayMode ??
    existingPendingPlay?.originalPlayMode ??
    (existingPendingPlay?.placementKind !== 'movement' ? existingPendingPlay?.playMode : undefined);
  return {
    cardId,
    playerId,
    playMode: 'effect',
    ...(preservedPlayMode
      ? { originalPlayMode: preservedPlayMode }
      : { placementKind: 'movement' as const, validDestinations: [targetZone] }),
    targetZone,
    fromZone,
    ...getOverflowPendingPlayOptions(existingPendingPlay, zoneChangeCause),
    resolutionDecision: createResolutionDecision(),
  };
}

function getOverflowPendingPlayOptions(
  existingPendingPlay: GameState['pendingPlayCard'] | undefined,
  zoneChangeCause: ZoneChangeCause | undefined,
) {
  return {
    resting: getOverflowResting(existingPendingPlay, zoneChangeCause),
    ...getDefinedPendingPlayOptions(existingPendingPlay),
    ...optionalPendingPlayCause(getPersistedOverflowCause(existingPendingPlay, zoneChangeCause)),
  };
}

function getDefinedPendingPlayOptions(pendingPlayCard: GameState['pendingPlayCard'] | undefined) {
  return Object.fromEntries(
    Object.entries({
      triggerOnPlayed: pendingPlayCard?.triggerOnPlayed,
      onPlayedBatch: pendingPlayCard?.onPlayedBatch,
      originalSourceZone: pendingPlayCard?.originalSourceZone,
      lookedCardReturnEdge: pendingPlayCard?.lookedCardReturnEdge,
      destinationZoneAfterPlay: pendingPlayCard?.destinationZoneAfterPlay,
      paySelectedCardCost: pendingPlayCard?.paySelectedCardCost,
      ignoreEnergy: pendingPlayCard?.ignoreEnergy,
      ignoreAp: pendingPlayCard?.ignoreAp,
    }).filter(([, value]) => value !== undefined),
  );
}

function getPersistedOverflowCause(
  existingPendingPlay: GameState['pendingPlayCard'] | undefined,
  zoneChangeCause: ZoneChangeCause | undefined,
): ZoneChangeCause | undefined {
  return existingPendingPlay?.zoneChangeCause ?? zoneChangeCause;
}

function getOverflowResting(
  existingPendingPlay: GameState['pendingPlayCard'] | undefined,
  zoneChangeCause: ZoneChangeCause | undefined,
): boolean {
  return existingPendingPlay?.resting ?? zoneChangeCause?.category === 'battle';
}

function optionalPendingPlayCause(cause: ZoneChangeCause | undefined) {
  return cause === undefined ? {} : { zoneChangeCause: cause };
}

/**
 * A replacement removes a card by splicing its field array directly. Keep the
 * combat role bookkeeping equivalent to a normal field departure before the
 * replacement card is placed. In particular, never transfer an attack to the
 * replacement card: an attacker that leaves the field ends this combat after
 * the pending replacement resolution settles.
 */
function isRoleCardRemoved(
  roleCardId: string | undefined,
  removedCardId: string,
  indexFallback: boolean,
): boolean {
  return roleCardId === removedCardId || (roleCardId == null && indexFallback);
}

function reindexAfterFieldRemoval(index: number | null, removedIndex: number): number | null {
  return index != null && removedIndex < index ? index - 1 : index;
}

function updateAttackerForFieldReplacement(
  G: GameState,
  playerId: string,
  zone: FieldLine,
  removedIndex: number,
  removedCardId: string,
): void {
  const combat = G.combatState;
  const removed = isRoleCardRemoved(
    combat.attackerCardId,
    removedCardId,
    combat.attackerId === playerId &&
      combat.attackerZone === zone &&
      combat.attackerIndex === removedIndex,
  );
  if (removed) {
    combat.attackerZone = undefined;
    combat.attackerIndex = null;
    if (combat.battleResult !== 'win') combat.phase = 'COMBAT_END';
  } else if (combat.attackerId === playerId && combat.attackerZone === zone) {
    combat.attackerIndex = reindexAfterFieldRemoval(combat.attackerIndex, removedIndex);
  }
}

function updateDefenderRoleForFieldReplacement(
  roleCardId: string | undefined,
  removedCardId: string,
  indexFallback: boolean,
  index: number | null,
  removedIndex: number,
  onFrontLine: boolean,
): number | null {
  if (isRoleCardRemoved(roleCardId, removedCardId, indexFallback)) return null;
  return onFrontLine ? reindexAfterFieldRemoval(index, removedIndex) : index;
}

export function updateCombatStateForFieldReplacement(
  G: GameState,
  playerId: string,
  zone: FieldLine,
  removedIndex: number,
  removedCard: CardInstance,
): void {
  const combat = G.combatState;
  const onFrontLine = zone === 'frontLine';
  updateAttackerForFieldReplacement(G, playerId, zone, removedIndex, removedCard.gameCardId);
  combat.blockerIndex = updateDefenderRoleForFieldReplacement(
    combat.blockerCardId,
    removedCard.gameCardId,
    combat.targetedPlayer === playerId && onFrontLine && combat.blockerIndex === removedIndex,
    combat.blockerIndex,
    removedIndex,
    combat.targetedPlayer === playerId && onFrontLine,
  );
  combat.snipeTargetIndex = updateDefenderRoleForFieldReplacement(
    combat.snipeTargetCardId,
    removedCard.gameCardId,
    combat.targetedPlayer === playerId && onFrontLine && combat.snipeTargetIndex === removedIndex,
    combat.snipeTargetIndex,
    removedIndex,
    combat.targetedPlayer === playerId && onFrontLine,
  );
}

export function replacementRemovalCause(
  cardId: string,
  playerId: string,
  originalPlayMode: NonNullable<GameState['pendingPlayCard']>['originalPlayMode'],
  zoneChangeCause: MovedToZoneEvent['zoneChangeCause'],
): NonNullable<MovedToZoneEvent['zoneChangeCause']> {
  return (
    zoneChangeCause ??
    (originalPlayMode === 'normal'
      ? { category: 'rule', kind: 'normalPlayCleanup', sourceCardId: cardId }
      : { category: 'ability', sourceCardId: cardId, sourcePlayerId: playerId })
  );
}
