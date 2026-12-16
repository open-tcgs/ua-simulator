// eslint-disable-next-line no-restricted-imports -- Import the owning PendingAbility type directly.
import type { PendingAbility } from '../../../../types/gameState/resolution/pendingAbility';
import { isCancellableAttackSwap } from '../../queries/swap';

/** Explicit attack-end or sideline offers can commit usage on acceptance. Cancellable swaps wait for a partner. */
export function defersExplicitTriggerUse(pending: PendingAbility): boolean {
  const { ability, originalCost } = pending;
  return (
    (ability.timing === 'onAttackEnd' || ability.timing === 'onSidelined') &&
    ability.optional === true &&
    ability.confirmOptionalBeforeActions === true &&
    !ability.cost &&
    !originalCost &&
    !ability.namedTurnLimit &&
    !isCancellableAttackSwap(pending)
  );
}
