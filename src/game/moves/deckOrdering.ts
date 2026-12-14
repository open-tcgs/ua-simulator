import { GameState, INVALID_MOVE } from '@core-types';
import { logger } from '@engine/utils';
import { updateMovementTracking } from '../effectResolver/execute';
import { resolveLookedCardPlayStep, resolveOrderCardsStep } from './deckOrdering/router';
import { OrderCardsArgs, ResolveLookedCardPlayArgs } from './deckOrdering/types';
import { validateActive } from './deckOrdering/validation';

export const orchestration = {
  orderCards: (G: GameState, playerId: string, args: OrderCardsArgs) => {
    const active = G.activeResolution;
    if (!validateActive(active)) {
      logger.debug('orderCards: no active resolution or revealed cards or ability');
      return INVALID_MOVE;
    }

    const eventCountBefore = G.turnHistory.events.length;
    const result = resolveOrderCardsStep(G, playerId, active!, args);
    if (result === INVALID_MOVE) {
      return INVALID_MOVE;
    }

    updateMovementTracking(G, eventCountBefore, G.turnHistory.events.length);
    return result;
  },
  resolveLookedCardPlay: (G: GameState, playerId: string, args: ResolveLookedCardPlayArgs) => {
    const active = G.activeResolution;
    if (!validateActive(active)) {
      logger.debug('resolveLookedCardPlay: no active resolution or ability');
      return INVALID_MOVE;
    }

    const eventCountBefore = G.turnHistory.events.length;
    const result = resolveLookedCardPlayStep(G, playerId, active!, args);
    if (result === INVALID_MOVE) {
      return INVALID_MOVE;
    }

    updateMovementTracking(G, eventCountBefore, G.turnHistory.events.length);
    return result;
  },
};
