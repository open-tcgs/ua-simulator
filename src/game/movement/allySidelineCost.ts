import type { GameState, ZoneChangeCause } from '@core-types';
import { createResolutionDecision } from '../effectResolver/logic/resolutionDecision';
import { findCardById } from '../effectResolver/queries/findCardById';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import type { ResolutionResult } from '../effectResolver/types';
import { findAllySidelineOffer } from './replacements';
import { commitMoveCard, moveCard } from './movement';

function getCostOffer(G: GameState, cardId: string, playerId: string, sourceCardId: string) {
  const card = findCardById(G, cardId);
  const source = findCardContainer(G, cardId);
  if (!card || !source || source.playerId !== playerId) return;
  return findAllySidelineOffer(G, card, source, {
    playerId,
    turnPlayerId: G.activeResolution?.turnPlayerId,
    previousZone: source.zone,
    destinationZone: 'sidelined',
    causeCardId: sourceCardId,
    zoneChangeCause: { category: 'cost', kind: 'paidCost', sourceCardId, sourcePlayerId: playerId },
  });
}

// Decide the entire payment before touching AP, rest state or any stack.
export function prepareAllyCostRemoval(
  G: GameState,
  ids: string[],
  sourceCardId: string,
  playerId: string,
): ResolutionResult | undefined {
  const active = G.activeResolution;
  if (!active || active.pendingMoveReplacement || !G.pendingAbilities.length) return;
  for (const cardId of ids) {
    if (active.sidelineCostChoices?.some((choice) => choice.cardId === cardId)) continue;
    const replacement = getCostOffer(G, cardId, playerId, sourceCardId);
    if (!replacement) continue;
    active.pendingMoveReplacement = {
      originalMove: {
        cardId,
        toZone: 'sidelined',
        sourceCardId,
        cause: { category: 'cost', kind: 'paidCost', sourceCardId, sourcePlayerId: playerId },
      },
      replacement,
      sidelineCost: true,
    };
    active.resolutionDecision = createResolutionDecision();
    return { status: 'WAITING_FOR_INPUT', stage: 'pickMoveReplacement', playerId };
  }
}

export function moveSidelineCostCard(
  G: GameState,
  cardId: string,
  sourceCardId: string,
  cause: ZoneChangeCause | 'cost',
) {
  const choice = G.activeResolution?.sidelineCostChoices?.find((c) => c.cardId === cardId);
  if (!choice?.accepted) return moveCard(G, cardId, 'sidelined', sourceCardId, undefined, cause);
  const paidCause: ZoneChangeCause =
    cause === 'cost' ? { category: 'cost', kind: 'paidCost', sourceCardId } : cause;
  return commitMoveCard(
    G,
    cardId,
    'removal',
    sourceCardId,
    undefined,
    paidCause,
    undefined,
    false,
    undefined,
    { removeRaidBaseId: choice.baseId },
  );
}
