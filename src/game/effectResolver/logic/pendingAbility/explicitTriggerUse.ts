// eslint-disable-next-line no-restricted-imports -- Import the owning PendingAbility type directly.
import type { PendingAbility } from '../../../../types/gameState/resolution/pendingAbility';

/** A cost-free attack-end or sideline ability with explicit confirmation commits usage on acceptance. */
export function defersExplicitTriggerUse({ ability, originalCost }: PendingAbility): boolean {
  return (
    (ability.timing === 'onAttackEnd' || ability.timing === 'onSidelined') &&
    ability.optional === true &&
    ability.confirmOptionalBeforeActions === true &&
    !ability.cost &&
    !originalCost &&
    !ability.namedTurnLimit
  );
}
