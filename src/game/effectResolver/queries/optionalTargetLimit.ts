import type { EffectAction, PendingAbility } from '@core-types';

/** Commit a cost-free optional target’s per-card limit when its target is confirmed. */
export function defersOptionalTargetLimit(pending: PendingAbility): boolean {
  const { ability } = pending;
  if (!ability.oncePerTurn || !ability.optional || ability.cost || pending.originalCost)
    return false;
  if (ability.choices?.length) return false;
  const opening = ability.actions[0];
  return (
    isRequiredReturn(opening) ||
    (ability.timing === 'onAttackEnd' &&
      !ability.confirmOptionalBeforeActions &&
      isRequiredHandSideline(opening))
  );
}

function isRequiredReturn(opening: EffectAction | undefined): boolean {
  return (
    opening?.type === 'moveToZone' &&
    opening.target === 'choice' &&
    opening.destinationZone === 'hand' &&
    opening.restrictions?.minSelection === 1
  );
}

function isRequiredHandSideline(opening: EffectAction | undefined): boolean {
  return (
    opening?.type === 'sideline' &&
    opening.target === 'choice' &&
    opening.restrictions?.targetField === 'self' &&
    opening.restrictions.zones?.length === 1 &&
    opening.restrictions.zones[0] === 'hand' &&
    opening.restrictions.minSelection === 1 &&
    opening.restrictions.maxSelection === 1
  );
}
