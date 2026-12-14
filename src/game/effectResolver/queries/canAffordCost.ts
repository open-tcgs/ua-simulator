import { CardInstance, CardAbility, Field, GameState } from '@core-types';
import { getPlayerField } from './getPlayerField';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getReturnToHandCostTargets } from './returnToHandCost';
import { resolveDynamicCount } from './resolveDynamicCount';
import { isResting } from '../../selectors/cardRuntime';
import { canSatisfyRestTargetCost } from './restTargetCost';
import { getDetachFromUnderCandidates } from './detachFromUnderCost';
import { canPayFieldOperationCost } from './canPayFieldOperationCost';
import { canSatisfySidelineRemovalCost, canSatisfySidelineTargetCost } from './targetedCost';
import { matchesHandToSidelineRestrictions } from './handToSidelineEnergy';

/**
 * Query that checks if a player can afford the cost for an ability.
 */
export function canAffordCost(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): boolean {
  const field = getPlayerField(G, playerId);

  if (!canAffordAp(field, cost)) return false;
  if (!canAffordResting(G, cost, sourceCardId, playerId)) return false;
  if (!canAffordSidelineComponents(G, cost, sourceCardId, playerId)) {
    return false;
  }
  if (!canSatisfySidelineRemovalCost(G, field, cost, sourceCardId, selectedCardId)) return false;
  if (!canSatisfySidelineTargetCost(G, field, cost, sourceCardId, selectedCardId, playerId))
    return false;
  if (!canAffordHandRequirement(G, field, cost, sourceCardId, playerId, selectedCardId))
    return false;
  if (!canAffordReturnToHand(G, field, cost, sourceCardId, playerId, selectedCardId)) return false;
  if (!canAffordRestTarget(G, field, cost, sourceCardId, selectedCardId)) return false;
  if (!canAffordDetachFromUnder(G, cost, sourceCardId, playerId, selectedCardId)) return false;

  return true;
}

function canAffordSidelineComponents(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
): boolean {
  return canAffordSidelineSelf(G, cost, sourceCardId, playerId);
}

function canAffordSidelineSelf(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
): boolean {
  if (!cost.sidelineSelf) return true;
  const source = findCardById(G, sourceCardId);
  const container = findCardContainer(G, sourceCardId);
  if (!source || !container || container.playerId !== playerId) return false;
  if (container.zone === 'hand') return true;
  if (container.zone !== 'frontLine' && container.zone !== 'energyLine') return false;
  return canPayFieldOperationCost(
    G,
    'sideline',
    source,
    playerId,
    sourceCardId,
    G.activeResolution?.context,
  );
}

function canAffordAp(field: Field, cost: NonNullable<CardAbility['cost']>): boolean {
  return !cost.ap || field.apAvailable >= cost.ap;
}

function canAffordResting(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
): boolean {
  if (!cost.resting) return true;
  const container = findCardContainer(G, sourceCardId);
  if (container && container.zone !== 'frontLine' && container.zone !== 'energyLine') {
    return false;
  }
  const card = findCardById(G, sourceCardId);
  return (
    !!card &&
    !isResting(card) &&
    canPayFieldOperationCost(G, 'rest', card, playerId, sourceCardId, G.activeResolution?.context)
  );
}

function canAffordHandRequirement(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): boolean {
  if (!cost.placeFromHandToSideline && !cost.discardRestrictions) return true;
  return canSatisifyHandRequirement(G, field, cost, sourceCardId, playerId, selectedCardId);
}

function canSatisifyHandRequirement(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): boolean {
  let requiredCount = cost.sidelineCount || 1;
  if (cost.dynamicSidelineCount) {
    requiredCount = Math.max(
      0,
      resolveDynamicCount(G, playerId, cost.dynamicSidelineCount, sourceCardId),
    );
  }
  if (requiredCount === 0) return true;

  if (Array.isArray(selectedCardId)) {
    return canSatisfySelectedHandCards(
      G,
      field,
      cost,
      sourceCardId,
      playerId,
      selectedCardId,
      requiredCount,
    );
  }

  if (selectedCardId) {
    return canSatisfySelectedHandCards(
      G,
      field,
      cost,
      sourceCardId,
      playerId,
      [selectedCardId],
      requiredCount,
    );
  }
  if (cost.placeFromHandToSideline || cost.discardRestrictions) {
    const eligibleCards = field.hand.filter((c: CardInstance) => c.gameCardId !== sourceCardId);
    if (!cost.discardRestrictions) {
      return eligibleCards.length >= requiredCount;
    }
    const matchingCards = eligibleCards.filter((c: CardInstance) =>
      matchesHandToSidelineRestrictions(G, c, cost.discardRestrictions, sourceCardId, playerId),
    );
    return matchingCards.length >= requiredCount;
  }
  return true;
}

function canSatisfySelectedHandCards(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardIds: string[],
  requiredCount: number,
): boolean {
  if (selectedCardIds.length !== requiredCount) return false;
  if (new Set(selectedCardIds).size !== selectedCardIds.length) return false;

  const selectedCards = selectedCardIds
    .map((id) =>
      field.hand.find((c: CardInstance) => c.gameCardId === id && c.gameCardId !== sourceCardId),
    )
    .filter((c): c is CardInstance => !!c);

  if (selectedCards.length !== selectedCardIds.length) return false;
  if (!cost.discardRestrictions) return selectedCards.length === requiredCount;

  return (
    selectedCards.length === requiredCount &&
    selectedCards.every((c) =>
      matchesHandToSidelineRestrictions(G, c, cost.discardRestrictions, sourceCardId, playerId),
    )
  );
}

function canAffordReturnToHand(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): boolean {
  if (!cost.returnToHand) return true;
  const { targets, fallback } = getReturnToHandCostTargets(G, field, cost, sourceCardId, playerId);
  if (typeof selectedCardId === 'string') return targets.includes(selectedCardId);
  return targets.length > 0 || !!fallback;
}

function canAffordDetachFromUnder(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): boolean {
  if (!cost.detachFromUnder) return true;

  const validTargets = getDetachFromUnderCandidates(
    G,
    cost.detachFromUnder,
    sourceCardId,
    playerId,
  );
  const requiredCount = cost.detachFromUnder.count || 1;

  if (selectedCardId !== undefined) {
    const selectedIds = Array.isArray(selectedCardId) ? selectedCardId : [selectedCardId];
    if (selectedIds.length !== requiredCount) return false;
    if (new Set(selectedIds).size !== selectedIds.length) return false;
    return selectedIds.every((id) => validTargets.some((entry) => entry.card.gameCardId === id));
  }

  return validTargets.length >= requiredCount;
}

function canAffordRestTarget(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  selectedCardId?: string | string[],
): boolean {
  if (!cost.restTarget) return true;
  return canSatisfyRestTargetCost(G, field, cost, sourceCardId, selectedCardId);
}
