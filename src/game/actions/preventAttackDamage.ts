import type { GameState } from '@core-types';
import type { PreventAttackDamageAction } from '../../types/actions/preventAttackDamage';

export function preventAttackDamageHandler(
  G: GameState,
  _action: PreventAttackDamageAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
): number {
  const combat = G.combatState;
  if (combat.attackerId !== playerId || combat.attackerCardId !== sourceCardId) return lastCount;

  // Attack start may already have selected every remaining Life card.
  combat.attackDamagePrevented = true;
  combat.lifeToTarget = 0;
  combat.targetedLife = [];
  return lastCount;
}
