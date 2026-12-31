import type { EffectAction } from '../../../types/actions/publicTypes';
import type { PendingPlayCard } from '../../../types/gameState/resolution/pendingPlayCard';
import type { GameState } from '../../../types/gameState/state';
import { fieldLineNeedsDisplacement } from '../../movement/placement';
import { getEffectPlayValidDestinations } from './checkPlayRestrictions';
import { findCardById } from './findCardById';
import { projectFieldCardPlacement } from './getFrontLineLimit';
import { getPlayerField } from './getPlayerField';

type FieldLine = 'frontLine' | 'energyLine';

/** Each offered line leaves a legal placement for every remaining card in order. */
export function getEmptySlotPlayDestinations(
  G: GameState,
  playerId: string,
  [cardId, ...remaining]: readonly string[],
  fixedLine?: FieldLine,
): FieldLine[] {
  const card = cardId && findCardById(G, cardId);
  if (!card) return [];
  const field = getPlayerField(G, playerId);
  return getEffectPlayValidDestinations(G, card, playerId, false, fixedLine).filter((line) => {
    if (fieldLineNeedsDisplacement(G, field, line, playerId, cardId, 'play')) return false;
    if (!remaining.length) return true;
    const projected = projectFieldCardPlacement(G, playerId, cardId, line);
    return getEmptySlotPlayDestinations(projected, playerId, remaining, fixedLine).length > 0;
  });
}

export function canPlaySelectedCardsInEmptySlots(
  G: GameState,
  action: EffectAction,
  playerId: string,
  cardIds: readonly string[],
): boolean {
  if (!cardIds.length) return true;
  const destinations = getEmptySlotSelectionDestinations(G, action, playerId, cardIds);
  return destinations === undefined || destinations.length > 0;
}

/** Undefined means the effect uses ordinary placement rules. */
export function getEmptySlotSelectionDestinations(
  G: GameState,
  action: EffectAction | undefined,
  playerId: string,
  cardIds: readonly string[],
): FieldLine[] | undefined {
  if (action?.type !== 'playCard' || !action.emptySlotsOnly) return undefined;
  const destination = action.destinationZone;
  return getEmptySlotPlayDestinations(
    G,
    playerId,
    cardIds,
    destination === 'frontLine' || destination === 'energyLine' ? destination : undefined,
  );
}

export function getPendingEmptySlotPlayDestinations(
  G: GameState,
  pending: PendingPlayCard | undefined,
): FieldLine[] | undefined {
  if (!pending?.emptySlotsOnly) return undefined;
  let projected = G;
  for (const { cardId, line } of pending.stagedHandPlays ?? []) {
    const hand = getPlayerField(projected, pending.playerId).hand;
    if (
      !hand.some((card) => card.gameCardId === cardId) ||
      !getEmptySlotPlayDestinations(projected, pending.playerId, [cardId], line).length
    ) {
      return [];
    }
    projected = projectFieldCardPlacement(projected, pending.playerId, cardId, line);
  }
  return getEmptySlotPlayDestinations(
    projected,
    pending.playerId,
    [pending.cardId, ...(pending.remainingCardIds ?? [])],
    pending.autoPlacement,
  );
}
