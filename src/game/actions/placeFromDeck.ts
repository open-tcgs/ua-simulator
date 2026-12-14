import { GameState, PlaceFromDeckAction, ZoneChangeCause } from '@core-types';
import { nanoid } from 'nanoid';
import { moveCard } from '../effectResolver/mutators/moveCard';
import {
  canEnterFieldZone,
  findCardContainer,
  getPlayerField,
  getEffectiveCount,
} from '../effectResolver/queries';
import { ResolverContext, ResolutionResult } from '../effectResolver/types';
import { logger } from '@engine/utils';
import { resolveDestinationTargetId } from '../effectResolver/queries/resolveDestinationTargetId';
import { getCardZone } from '../effectResolver/queries/getCardZone';
import { appendSavedActionResult, initializeSavedActionResult } from './saveActionResult';
import { buildAbilityMoveCause } from './zoneChangeCause';

function setPlacedUnderVisibility(field: ReturnType<typeof getPlayerField>, sourceCardId: string) {
  const parentCard =
    field.frontLine.find((candidate) => candidate.gameCardId === sourceCardId) ??
    field.energyLine.find((candidate) => candidate.gameCardId === sourceCardId);
  const placedCard = parentCard?.cardsUnder?.[parentCard.cardsUnder.length - 1];
  if (placedCard) {
    placedCard.visibility = 'private';
  }
}

function getDeckPlacementCount(
  action: PlaceFromDeckAction,
  effectiveCount: ReturnType<typeof getEffectiveCount>,
  deckLength: number,
  lastCount: number,
) {
  if (effectiveCount === 'all') return deckLength;
  return effectiveCount ?? action.count ?? lastCount;
}

function placeDeckCard(
  G: GameState,
  field: ReturnType<typeof getPlayerField>,
  cardId: string,
  destinationZone: NonNullable<PlaceFromDeckAction['destinationZone']>,
  destinationCardId: string,
  cause: ZoneChangeCause,
  ctx: ResolverContext | undefined,
): ResolutionResult | boolean {
  const source = findCardContainer(G, cardId);
  const card = source?.container.find((candidate) => candidate.gameCardId === cardId);
  if (card && source && !canEnterFieldZone(G, card, source.playerId, destinationZone)) {
    return false;
  }
  const result = moveCard(G, cardId, destinationZone, destinationCardId, ctx, cause);
  if (typeof result === 'object' && 'status' in result) return result;
  if (destinationZone === 'under') {
    setPlacedUnderVisibility(field, destinationCardId);
  }
  return true;
}

/**
 * Handle 'placeFromDeck' action.
 * Moves cards from a deck edge to a destination zone without revealing them first.
 */
export const placeFromDeckHandler = (
  G: GameState,
  action: PlaceFromDeckAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const field = getPlayerField(G, playerId);
  const effectiveCount = getEffectiveCount(G, action, sourceCardId, playerId);
  initializeSavedActionResult(G, action.saveResultAs);

  const count = getDeckPlacementCount(action, effectiveCount, field.deck.length, lastCount);

  if (field.deck.length === 0 || count <= 0) {
    logger.debug('placeFromDeck: No cards to move or count is 0');
    return 0;
  }

  const destinationZone = action.destinationZone || 'under';
  const destinationCardId = resolveDeckPlacementHost(G, action, sourceCardId, playerId);
  if (!destinationCardId) return 0;
  let placed = 0;

  // Snapshot in movement order so moveCard can extract each card and record its movement.
  const cardsToMove =
    action.sourceEdge === 'bottom'
      ? field.deck.slice(0, count)
      : field.deck.slice(-count).reverse();
  const cause = buildDeckPlacementCause(destinationZone, sourceCardId, ctx);

  for (const card of cardsToMove) {
    const eventCountBeforeMove = action.saveResultAs ? G.turnHistory.events.length : undefined;
    const result = placeDeckCard(
      G,
      field,
      card.gameCardId,
      destinationZone,
      destinationCardId,
      cause,
      ctx,
    );
    recordSavedPlacement(G, action, card.gameCardId, eventCountBeforeMove);
    if (typeof result === 'object') return result;
    grantRemovalPlayPermission(G, action, card.gameCardId, playerId, sourceCardId);
    placed += Number(result);
  }

  logger.debug(`placeFromDeck: Moved ${placed} cards to ${destinationZone}`);
  return placed;
};

function resolveDeckPlacementHost(
  G: GameState,
  action: PlaceFromDeckAction,
  sourceCardId: string,
  playerId: string,
): string | undefined {
  const host = resolveDestinationTargetId(
    G.activeResolution,
    action.destinationTarget,
    sourceCardId,
  );
  if (action.destinationTarget !== 'causalSource') return host ?? sourceCardId;
  return host && getCardZone(G, host, playerId) ? host : undefined;
}

function buildDeckPlacementCause(
  zone: NonNullable<PlaceFromDeckAction['destinationZone']>,
  sourceCardId: string,
  ctx?: ResolverContext,
): ZoneChangeCause {
  const { battleResult, attackerCardId, blockerCardId } = ctx?.triggerContext ?? {};
  return {
    ...buildAbilityMoveCause(zone, sourceCardId, nanoid(8), ctx),
    battleResult,
    attackerCardId,
    blockerCardId,
  };
}

function recordSavedPlacement(
  G: GameState,
  action: PlaceFromDeckAction,
  cardId: string,
  eventCountBeforeMove?: number,
): void {
  if (!action.saveResultAs || eventCountBeforeMove === undefined) return;
  const moved = G.turnHistory.events
    .slice(eventCountBeforeMove)
    .some((event) => event.type === 'movedToZone' && event.cardId === cardId);
  if (moved) appendSavedActionResult(G, action.saveResultAs, cardId);
}

function grantRemovalPlayPermission(
  G: GameState,
  action: PlaceFromDeckAction,
  cardId: string,
  playerId: string,
  sourceCardId: string,
): void {
  if (!action.grantPlayPermission || action.destinationZone !== 'removal') return;
  if (!getPlayerField(G, playerId).removal.some((card) => card.gameCardId === cardId)) return;
  G.fieldEffects.push({
    type: 'playPermission',
    originZone: 'removal',
    cardId,
    playerId,
    sourceCardId,
    duration: action.grantPlayPermission.duration,
  });
}
