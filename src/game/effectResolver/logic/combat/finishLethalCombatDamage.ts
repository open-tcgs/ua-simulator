import type { GameState } from '@core-types';
import { hasDepletedLife } from '../../../gameEnd';
import { settleUnclaimedLifeCard } from '../../../movement/life';
import { getPlayerField } from '../../queries/getPlayerField';

function getPendingLifeTriggers(G: GameState, playerId: string) {
  return [
    ...G.pendingAbilities,
    ...G.triggerBuffer,
    ...(G.suspendedTriggerBuffer?.triggers ?? []),
    ...(G.lifeTriggerWindows ?? []).flatMap((window) =>
      window.unresolvedGroups.flatMap((group) => group.abilities),
    ),
  ].filter((pending) => pending.playerId === playerId && pending.ability.timing === 'onTrigger');
}

/** A Final can keep a depleted defender in the game and preserve trigger ordering. */
export function finishLethalCombatDamage(G: GameState): boolean {
  const { phase, attackerId, targetedPlayer } = G.combatState;
  if (
    phase !== 'RESOLVING_LIFE_TRIGGERS' ||
    !attackerId ||
    !targetedPlayer ||
    G.pendingGameEnd ||
    !hasDepletedLife(G, targetedPlayer)
  ) {
    return false;
  }

  const lifeTriggers = getPendingLifeTriggers(G, targetedPlayer);
  if (lifeTriggers.some(({ ability }) => ability.triggerType === 'final')) return false;

  G.pendingGameEnd = { winner: attackerId, reason: 'lifeDepleted' };
  const sourceIds = new Set(lifeTriggers.map(({ sourceCardId }) => sourceCardId));
  const field = getPlayerField(G, targetedPlayer);
  const unclaimed = G.resolution.filter((card) => sourceIds.has(card.gameCardId));
  for (const card of unclaimed) {
    settleUnclaimedLifeCard(G, field, card, 'sidelined', true);
  }

  G.pendingAbilities = [];
  G.triggerBuffer = [];
  G.triggerBufferPlayerId = null;
  G.suspendedTriggerBuffer = undefined;
  G.lifeTriggerWindows = [];
  G.activeResolution = undefined;
  G.pendingPlayCard = undefined;
  G.combatState.phase = 'COMBAT_END';
  return true;
}
