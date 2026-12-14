import { ConditionBranch, ConditionHandler } from './types';

/**
 * Inverts a battle result from attacker perspective to defender perspective.
 * attacker 'win' → defender 'loss', attacker 'loss' → defender 'win'.
 * 'notBlocked' stays 'notBlocked' (no blocker was involved).
 */
function invertBattleResult(result: string): string {
  if (result === 'win') return 'loss';
  if (result === 'loss') return 'win';
  return result;
}

export const battleResultHandler: ConditionHandler<ConditionBranch<'battleResult'>> = (
  G,
  condition,
  sourceCardId,
  _playerId,
  context,
) => {
  // Case 1: Context has the battleResult key (e.g., during onAttackEnd)
  // If the key is present, we must use it and NOT fall back to history.
  if (context && 'battleResult' in context) {
    if (!context.battleResult) return false;

    let effectiveResult: string = context.battleResult;

    // If the card being evaluated is the blocker, invert the result
    // so that the attacker's 'loss' becomes the defender's 'win'.
    if (context.blockerCardId && sourceCardId === context.blockerCardId) {
      effectiveResult = invertBattleResult(effectiveResult);
    }

    return effectiveResult === condition.value;
  }

  // Case 2: Fallback to turnHistory (scoped to sourceCardId)
  // This is used for timings like onCombatPhaseEnd where context is missing.
  const lastCombat = [...G.turnHistory.events]
    .reverse()
    .find(
      (e) =>
        e.type === 'battleResolved' &&
        (e.attackerId === sourceCardId || e.blockerId === sourceCardId),
    );

  if (!lastCombat || lastCombat.type !== 'battleResolved') return false;

  let result: string = lastCombat.result;
  // If the source card is the blocker in the event, invert
  if (lastCombat.blockerId && sourceCardId === lastCombat.blockerId) {
    result = invertBattleResult(result);
  }

  return result === condition.value;
};
