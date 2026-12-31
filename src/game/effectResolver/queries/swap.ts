import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { EffectAction, GameState, ZoneChangeCause } from '@core-types';
import type { PendingAbility } from '../../../types/gameState/resolution/pendingAbility';
import { canEnterFieldZone } from './canEnterFieldZone';
import { canMoveToFrontLine, checkPlayRestrictions } from './checkPlayRestrictions';
import { findCardContainer } from './findCardContainer';
import { isImmobileLineMovement } from './isImmobileLineMovement';
import { isMovementRestricted } from './isMovementRestricted';
import { isTargetProtected } from './isTargetProtected';

/** A selection explicitly bounded to one card swaps that card with the source. */
export function isSinglePartnerSwap(action: EffectAction): boolean {
  return (
    action.type === 'swap' &&
    !action.targetGroups?.length &&
    action.restrictions?.maxSelection === 1
  );
}

/** A cost-free optional attack swap is used only when a legal partner is confirmed. */
export function isCancellableAttackSwap(pending: PendingAbility): boolean {
  const { ability } = pending;
  return (
    (ability.timing === 'onAttack' || ability.timing === 'onAttackEnd') &&
    !!ability.optional &&
    !!(ability.oncePerTurn || ability.namedOPT) &&
    !ability.cost &&
    !pending.originalCost &&
    hasSingleSwapSelection(ability)
  );
}

function hasSingleSwapSelection(ability: PendingAbility['ability']): boolean {
  if (ability.choices?.length || ability.actions.length !== 1) return false;
  const [action] = ability.actions;
  return action.type === 'swap' && action.target === 'choice' && isSinglePartnerSwap(action);
}

export function getSwapPosition(G: GameState, cardId: string) {
  const position = findCardContainer(G, cardId);
  if (!position) return undefined;
  const index = position.container.findIndex((card) => card?.gameCardId === cardId);
  const card = position.container[index];
  return card ? { ...position, index, card } : undefined;
}

type SwapPosition = NonNullable<ReturnType<typeof getSwapPosition>>;

function canSwapCardTo(
  G: GameState,
  from: SwapPosition,
  to: SwapPosition,
  playerId: string,
  sourceCardId: string,
  cause: ZoneChangeCause,
): boolean {
  const { card, playerId: ownerId } = from;
  const destination = to.zone;
  return (
    canEnterFieldZone(G, card, ownerId, destination) &&
    (destination !== 'frontLine' || from.zone === destination || canSwapIntoFrontLine(G, from)) &&
    !isTargetProtected(G, card, sourceCardId, playerId, 'moveToZone', destination) &&
    !isImmobileLineMovement(G, card, destination, cause) &&
    !isMovementRestricted(G, card, ownerId, destination, cause, from.zone)
  );
}

function canSwapIntoFrontLine(G: GameState, { card, playerId }: SwapPosition): boolean {
  const restriction = resolveCardDefinition(card).type === 'character' ? resolveCardDefinition(card).intrinsicMovementRestriction : undefined;
  if (restriction && restriction.destinationZone !== 'energyLine') {
    // Intrinsic movement exceptions are enforced by the cause-aware movement check.
    return checkPlayRestrictions(G, card, playerId, 'frontLine', { forMovement: true });
  }
  return canMoveToFrontLine(G, card, playerId);
}

/** Resolve and validate both destinations before either position is overwritten. */
export function getLegalSwapPair(
  G: GameState,
  firstId: string,
  secondId: string,
  playerId: string,
  sourceCardId: string,
  cause: ZoneChangeCause = { category: 'ability', sourcePlayerId: playerId, sourceCardId },
) {
  if (firstId === secondId) return undefined;
  const first = getSwapPosition(G, firstId);
  const second = getSwapPosition(G, secondId);
  if (!first || !second) return undefined;
  if (!canSwapCardTo(G, first, second, playerId, sourceCardId, cause)) return undefined;
  if (!canSwapCardTo(G, second, first, playerId, sourceCardId, cause)) return undefined;
  return [first, second] as const;
}
