import type { PendingAbility } from '@core-types';

/** A cost-free optional target commits usage before the defender's required line decision. */
export function isOptionalAttackTargetForLineMove(pending: PendingAbility): boolean {
  const { ability } = pending;
  if (ability.timing !== 'onAttack' || !ability.namedOPT || ability.cost || pending.originalCost)
    return false;
  if (ability.choices?.length || ability.actions.length !== 2) return false;
  return hasOptionalTargetBeforeLineMove(ability.actions);
}

function hasOptionalTargetBeforeLineMove(actions: PendingAbility['ability']['actions']): boolean {
  const [choose, move] = actions;
  if (choose.type !== 'chooseTarget' || choose.target !== 'opponentChoice' || !choose.resultKey)
    return false;
  if (choose.restrictions?.minSelection !== 0 || choose.restrictions.maxSelection !== 1)
    return false;
  return (
    move.type === 'lineMove' &&
    move.target === 'opponentDecision' &&
    move.restrictions?.savedResultKey === choose.resultKey
  );
}
