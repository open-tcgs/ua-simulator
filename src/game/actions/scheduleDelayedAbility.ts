import { GameState, ScheduleDelayedAbilityAction } from '@core-types';
import { findCardById } from '../effectResolver/queries';
import { registerScheduledAbility } from '../effectResolver/reactionRegistrations';

export function scheduleDelayedAbilityHandler(
  G: GameState,
  action: ScheduleDelayedAbilityAction,
  sourceCardId: string,
  playerId: string,
): number {
  const sourceCard = findCardById(G, sourceCardId);
  const triggerPlayerId =
    action.triggerPlayer === 'self'
      ? playerId
      : playerId === G.playerId
        ? G.playerTwoId
        : G.playerId;
  if (!sourceCard || !triggerPlayerId) return 0;

  registerScheduledAbility(G, action, sourceCard, playerId, triggerPlayerId);

  return 1;
}
