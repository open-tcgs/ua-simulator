import { GameState, RaidAction } from '@core-types';
import { resolveTargetIds, findCardContainer } from '../effectResolver/queries';
import { isRaidPrerequisitesMet } from '../effectResolver/queries/checkRaidPrerequisites';
import { ResolutionResult } from '../effectResolver/types';
import { createResolutionDecision } from '../effectResolver/logic/resolutionDecision';

export const raidHandler = (
  G: GameState,
  action: RaidAction,
  sourceCardId: string,
  playerId: string,
): number | ResolutionResult => {
  const cardId =
    action.target === 'choice'
      ? resolveTargetIds(G, action, sourceCardId, playerId)[0]
      : sourceCardId;
  if (!cardId) return 0;
  const cardInfo = findCardContainer(G, cardId);

  if (cardInfo) {
    const raidCard = cardInfo.container.find((card) => card.gameCardId === cardId);
    if (raidCard && !isRaidPrerequisitesMet(G, raidCard, playerId)) return 0;
  }

  // If the target is NOT on the field, we are initiating a raid with a card from another zone (e.g. sideline)
  if (cardInfo && !['frontLine', 'energyLine'].includes(cardInfo.zone)) {
    G.pendingPlayCard = {
      cardId,
      resting: false, // Raids from event effects are usually active unless specified
      playerId,
      playMode: 'effect',
      fromZone: cardInfo.zone,
      originalSourceZone: cardInfo.zone,
      isRaid: true,
      zoneChangeCause: {
        category: 'ability',
        sourceCardId,
        sourcePlayerId: playerId,
        sourceAbilityId: G.activeResolution?.ability?.id,
      },
      resolutionDecision: createResolutionDecision(),
    };
    // Return a ResolutionResult to signal that the engine should pause for placement.
    // This also prevents executeActionStep from double-incrementing the actionIndex prematurely.
    return {
      status: 'WAITING_FOR_INPUT',
      stage: 'pickRaidTarget',
      playerId,
    };
  }

  // Standard interactive raid target selection handling
  // (handled by iterateActions pausing before calling this, but we return 0 for safety)
  return 0;
};
