import { ConditionHandler } from './types';

/**
 * Checks if the source card was played on the current turn.
 * Scans G.turnHistory.events for a 'playedCard' event matching the sourceCardId.
 */
export const onlyTurnPlayedHandler: ConditionHandler = (G, _condition, sourceCardId) => {
  const wasPlayedThisTurn = G.turnHistory.events.some(
    (event) => event.type === 'playedCard' && event.cardId === sourceCardId,
  );
  const expected = 'value' in _condition ? _condition.value : undefined;
  return expected === false ? !wasPlayedThisTurn : wasPlayedThisTurn;
};
