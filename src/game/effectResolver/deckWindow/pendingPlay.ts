import { cardStorage } from '../../movement/cardStorage';
import { ActiveResolution, GameState } from '@core-types';
import { finishCurrentAndTryNext } from '../logic/pendingAbility/utils';

export function continueAfterPendingPlaySelection(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  selectionCount: number,
): { selectionCount: number; stage: 'resolveAbilities' | 'pickRaidTarget' } | null {
  const pendingPlayCardId = G.pendingPlayCard?.cardId;
  if (!G.pendingPlayCard) {
    return null;
  }

  if (G.pendingPlayCard.isRaid) {
    cardStorage.replaceZone(active, 'revealedCards', undefined);
    return {
      selectionCount,
      stage: 'pickRaidTarget',
    };
  }

  // A final window may still owe a branch choice after the selected card enters.
  if (
    active.executingPreChoiceActions ||
    hasRemainingActions(active) ||
    G.pendingPlayCard.saveResultAs
  ) {
    return { selectionCount, stage: 'resolveAbilities' };
  }

  finishCurrentAndTryNext(G, playerId);
  if (pendingPlayCardId) {
    G.activeResolution = {
      sourceCardId: pendingPlayCardId,
    };
  }

  return {
    selectionCount,
    stage: 'resolveAbilities',
  };
}

function hasRemainingActions(active: ActiveResolution): boolean {
  return (active.actionIndex ?? 0) < (active.ability?.actions.length ?? 0);
}
