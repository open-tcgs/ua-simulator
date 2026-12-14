import { EffectAction, GameState, INVALID_MOVE } from '@core-types';
import { placeRemainingLookedCardsStep } from '../effectResolver/deckWindow/placement';

export const placeRemainingLookedCardsHandler = (
  G: GameState,
  action: EffectAction,
  _sourceCardId: string,
  playerId: string,
): number => {
  if (action.type !== 'placeRemainingLookedCards' || !action.lookId) {
    return 0;
  }

  const deckWindow = G.activeResolution?.deckWindows?.[action.lookId];
  if (!deckWindow) {
    return 0;
  }

  const active = G.activeResolution;
  if (!active) {
    return 0;
  }

  const result = placeRemainingLookedCardsStep(
    G,
    playerId,
    active,
    action,
    deckWindow.cards.map((card) => card.gameCardId),
  );

  if (result === INVALID_MOVE) {
    return 0;
  }

  return typeof result === 'object' ? result.selectionCount : 0;
};
