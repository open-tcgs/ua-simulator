import type { GameState } from '../../types/gameState';
import { SearchZoneAction } from '../../types/actions/families';
import { moveCard } from '../effectResolver/mutators/moveCard';
import {
  findCardContainer,
  getOpponentField,
  getPlayerField,
  getValidTargetsForAction,
  matchesRestrictions,
  getZoneCards,
} from '../effectResolver/queries';
import { ResolverContext } from '../effectResolver/types';

function getSearchZoneSource(action: SearchZoneAction) {
  return action.restrictions?.zones?.[0];
}

function getSearchZoneDestination(action: SearchZoneAction) {
  return action.destinationZone;
}

function getSearchZoneFields(G: GameState, action: SearchZoneAction, playerId: string) {
  if (action.restrictions?.targetField === 'any') {
    return [getPlayerField(G, playerId), getOpponentField(G, playerId)];
  }

  if (action.restrictions?.targetField === 'opponent' || action.target === 'opponentDecision') {
    return [getOpponentField(G, playerId)];
  }

  return [getPlayerField(G, playerId)];
}

function isInteractiveSearchZone(action: SearchZoneAction): boolean {
  if (action.isInteractive !== undefined) return action.isInteractive;
  if (action.chosenTargets !== undefined) return true;
  return (
    action.target === 'choice' ||
    action.target === 'opponentChoice' ||
    action.target === 'opponentDecision'
  );
}

function getAutomaticSearchZoneTargetIds(
  action: SearchZoneAction,
  matchingCardIds: string[],
): string[] {
  return matchingCardIds.slice(0, action.count ?? 1);
}

function getInteractiveSearchZoneTargetIds(
  G: GameState,
  action: SearchZoneAction,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): string[] {
  const validTargetIds: string[] = [];

  for (const targetId of action.chosenTargets ?? []) {
    const validTargets = getValidTargetsForAction(
      G,
      { ...action, chosenTargets: validTargetIds },
      playerId,
      sourceCardId,
      ctx?.triggerContext,
    );
    if (validTargets.includes(targetId)) {
      validTargetIds.push(targetId);
    }
  }

  return validTargetIds;
}

function saveSearchZoneResult(G: GameState, action: SearchZoneAction, movedTargetIds: string[]) {
  if (!action.resultKey || !G.activeResolution) return;
  if (!G.activeResolution.savedActionResults) {
    G.activeResolution.savedActionResults = {};
  }
  G.activeResolution.savedActionResults[action.resultKey] = movedTargetIds;
}

/**
 * Handle 'searchZone' action.
 * Searches a specific zone (defined in restrictions.zones) for cards matching restrictions
 * and moves them to a destination zone.
 */
export const searchZoneHandler = (
  G: GameState,
  action: SearchZoneAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number => {
  const sourceZone = getSearchZoneSource(action);
  if (!sourceZone) {
    console.warn('searchZoneHandler: No source zone specified in restrictions.zones', action);
    return 0;
  }

  const destinationZone = getSearchZoneDestination(action);
  if (!destinationZone || destinationZone === 'none') {
    console.warn('searchZoneHandler: No destination zone specified', action);
    return 0;
  }

  const cardsInZone = getSearchZoneFields(G, action, playerId).flatMap((field) =>
    getZoneCards(field, sourceZone),
  );

  // Filter cards based on restrictions
  const matchingCards = cardsInZone.filter((card) =>
    card
      ? matchesRestrictions(card, action.restrictions || {}, { G, sourceCardId, playerId })
      : false,
  );

  const matchingCardIds = matchingCards.map((card) => card!.gameCardId);
  const targetIds = isInteractiveSearchZone(action)
    ? getInteractiveSearchZoneTargetIds(G, action, sourceCardId, playerId, ctx)
    : getAutomaticSearchZoneTargetIds(action, matchingCardIds);

  // Execute movement
  const movedTargetIds: string[] = [];
  targetIds.forEach((id) => {
    moveCard(G, id, destinationZone, sourceCardId, ctx, 'ability');
    if (findCardContainer(G, id)?.zone === destinationZone) {
      movedTargetIds.push(id);
    }
  });

  saveSearchZoneResult(G, action, movedTargetIds);

  return movedTargetIds.length;
};
