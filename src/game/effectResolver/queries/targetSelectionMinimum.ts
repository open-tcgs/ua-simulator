import type { CardAbility, EffectAction, PendingAbility } from '@core-types';
import { hasActionField } from './actionLike';
import { getHandDiscardSelectionMin } from './handDiscardSelection';

export function getTargetSelectionMinimum(action: EffectAction, ability?: CardAbility): number {
  const restrictions = hasActionField(action, 'restrictions') ? action.restrictions : undefined;
  const actionMinimum = hasActionField(action, 'minSelection') ? action.minSelection : undefined;
  const fallback =
    ability?.timing === 'onTrigger' && ability.triggerType === 'special'
      ? 1
      : (getHandDiscardSelectionMin(action) ?? 0);
  return restrictions?.minSelection ?? actionMinimum ?? fallback;
}

function getGroupedTargetMinimum(action: EffectAction): number | undefined {
  if (!hasActionField(action, 'targetGroups') || !action.targetGroups?.length) return undefined;
  return action.targetGroups.reduce(
    (total, group) => total + ('maxCount' in group ? (group.minCount ?? 0) : (group.count ?? 0)),
    0,
  );
}

/** Lower bound on the number of eligible candidates needed to open a prompt. */
export function getRequiredTargetCandidates(action: EffectAction, ability: CardAbility): number {
  const groupMinimum = getGroupedTargetMinimum(action);
  if (groupMinimum !== undefined) return groupMinimum;
  const restrictions = hasActionField(action, 'restrictions') ? action.restrictions : undefined;
  if (restrictions?.allowedSelectionCounts?.length) {
    return Math.min(...restrictions.allowedSelectionCounts);
  }
  if (
    hasActionField(action, 'selectionRelation') &&
    action.selectionRelation &&
    hasActionField(action, 'count') &&
    typeof action.count === 'number'
  ) {
    return action.count;
  }
  return getTargetSelectionMinimum(action, ability);
}

/** A required field target is selected before this ability's branch resolves. */
export function hasOpeningRequiredFieldSelection(ability: CardAbility): boolean {
  const [action] = ability.actions;
  if (!ability.resolveActionsBeforeChoice || action?.type !== 'chooseTarget') return false;
  const zones = action.restrictions?.zones;
  return (
    !action.conditions?.length &&
    !!zones?.length &&
    zones.every((zone) => zone === 'frontLine' || zone === 'energyLine') &&
    getRequiredTargetCandidates(action, ability) > 0
  );
}

/** Keep the initial selection visible so the player can decline a printed "may". */
export function canDeclineInitialCountedSelection(pending: PendingAbility): boolean {
  const { ability } = pending;
  if (!ability.optional || ability.cost || pending.originalCost || ability.choices?.length)
    return false;
  const action = ability.actions[0];
  return (
    !!action &&
    ['searchZone', 'sideline', 'moveToZone'].includes(action.type) &&
    hasActionField(action, 'target') &&
    ['choice', 'opponentChoice'].some((target) => target === action.target) &&
    getRequiredTargetCandidates(action, ability) > 0
  );
}

export function hasExplicitZeroTargetMinimum(action: EffectAction, ability: CardAbility): boolean {
  return (
    hasActionField(action, 'minSelection') &&
    action.minSelection === 0 &&
    getRequiredTargetCandidates(action, ability) === 0
  );
}

/** Keep the event placement decision when its result sets the next attack target's range. */
function keepsInitialEventPlacementPrompt(pending: PendingAbility): boolean {
  const { ability } = pending;
  const [placement, payoff] = ability.actions;
  return (
    ability.timing === 'onAttack' &&
    ability.optional === true &&
    !ability.cost &&
    !pending.originalCost &&
    !ability.choices?.length &&
    isOptionalEventPlacement(placement) &&
    sidelinesOpponentBasedOnPlacement(payoff)
  );
}

function isOptionalEventPlacement(placement: EffectAction | undefined): boolean {
  if (placement?.type !== 'sideline') return false;
  const { restrictions } = placement;
  if (!restrictions) return false;
  const { zones, type, minSelection } = restrictions;
  const handOnly = zones?.length === 1 && zones[0] === 'hand';
  return (
    placement.target === 'choice' &&
    placement.isInteractive === true &&
    handOnly &&
    type === 'event' &&
    minSelection === 0
  );
}

function sidelinesOpponentBasedOnPlacement(payoff: EffectAction | undefined): boolean {
  if (payoff?.type !== 'sideline' || payoff.target !== 'opponentChoice') return false;
  const range = payoff.restrictions?.dynamicBpMax;
  return !!range && 'source' in range && range.source === 'lastActionResultCount';
}

export function keepsInitialSelectionPrompt(pending: PendingAbility): boolean {
  return keepsInitialEventPlacementPrompt(pending) || canDeclineInitialCountedSelection(pending);
}
