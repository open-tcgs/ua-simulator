import type { CombatResolutionPhase } from '../../../types/gameState/combat';
import type { ConditionBranch, ConditionHandler } from './types';

const battlePhases = new Set<CombatResolutionPhase>([
  'RESOLVING_BLOCK_TRIGGERS',
  'RESOLVING_ATTACK_BLOCKED_TRIGGERS',
  'BATTLE_RESOLUTION',
  'RESOLVING_ATTACK_WIN_TRIGGERS',
  'RESOLVING_BLOCK_WIN_TRIGGERS',
  'IMPACT_LIFE_TARGETING',
]);

/** The combat phase can also contain a direct attack on Life. */
export const inBattleHandler: ConditionHandler<ConditionBranch<'inBattle'>> = (
  G,
  _condition,
  sourceCardId,
) => {
  const { phase, attackType, attackerCardId, blockerCardId, battleResult } = G.combatState;
  if (!attackerCardId || !blockerCardId) return false;
  if (sourceCardId !== attackerCardId && sourceCardId !== blockerCardId) return false;

  if (phase === 'RESOLVING_ATTACK_UNBLOCKED_TRIGGERS') return attackType === 'snipe';
  // Impact's Life triggers resolve as part of winning the battle.
  if (phase === 'RESOLVING_LIFE_TRIGGERS') return battleResult === 'win';
  return phase !== undefined && battlePhases.has(phase);
};
