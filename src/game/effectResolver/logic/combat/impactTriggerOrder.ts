import type { GameState, PendingAbility } from '@core-types';
import type { ResolutionResult } from '../../types';
import { queueAbilityInstance } from '../../mutators/queueAbilityInstance';

/** Presents Impact alongside the turn player's other battle-win effects. */
export function offerImpactTriggerOrder(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  damage: number,
): ResolutionResult | void {
  if (G.triggerBuffer.length === 0) return;
  if (!G.triggerBuffer.some((trigger) => trigger.playerId === playerId)) {
    deferUntilAfterImpact(G, []);
    return;
  }

  G.triggerBuffer.push({
    sourceCardId,
    playerId,
    isImpactOrderEntry: true,
    ability: {
      id: 'combat-impact-order-entry',
      timing: 'onAttackWin',
      description: 'Impact (' + damage + ')',
      actions: [],
    },
  });
  G.triggerBufferPlayerId = playerId;
  G.stage = 'orderTriggers';
  return { status: 'WAITING_FOR_INPUT', stage: 'orderTriggers', playerId };
}

function deferUntilAfterImpact(G: GameState, ordered: PendingAbility[]): void {
  G.combatState.impactFollowUp = { phase: 'beforeImpact', ordered, buffered: G.triggerBuffer };
  G.triggerBuffer = [];
}

export function commitImpactTriggerOrder(
  G: GameState,
  playerId: string,
  ordered: PendingAbility[],
): boolean {
  const impactIndex = ordered.findIndex((trigger) => trigger.isImpactOrderEntry);
  if (impactIndex < 0) return false;

  G.triggerBuffer = G.triggerBuffer.filter((trigger) => trigger.playerId !== playerId);
  deferUntilAfterImpact(G, ordered.slice(impactIndex + 1));
  ordered.slice(0, impactIndex).forEach((trigger) => queueAbilityInstance(G, trigger));
  G.triggerBufferPlayerId = null;
  return true;
}

/** Resume ordered effects before the defender can process the revealed Life. */
export function releaseImpactFollowUp(G: GameState): void {
  const followUp = G.combatState.impactFollowUp;
  if (followUp?.phase !== 'beforeImpact') return;
  G.combatState.impactFollowUp = { phase: 'afterImpact' };
  followUp.ordered.forEach((trigger) => queueAbilityInstance(G, trigger));
  G.triggerBuffer.unshift(...followUp.buffered);
}
