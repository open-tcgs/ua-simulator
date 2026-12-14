import type { PendingAbility } from '@core-types';

/** These activations commit when their initial, cost-free energy selection is confirmed. */
export function isCancellableEnergySelection(pending: PendingAbility): boolean {
  const { ability } = pending;
  const action = ability.actions[0];
  return (
    ability.timing === 'activateMain' &&
    Boolean(ability.namedOPT) &&
    !ability.cost &&
    !pending.originalCost &&
    !ability.choices?.length &&
    action?.type === 'moveToZone' &&
    action.target === 'choice' &&
    hasRequiredEnergyMinimum(action.restrictions)
  );
}

function hasRequiredEnergyMinimum(restrictions?: { selectionRequiredEnergyMin?: number }): boolean {
  return restrictions?.selectionRequiredEnergyMin !== undefined;
}
