import type { EffectAction, GameState } from '@core-types';
import { getEffectiveCount } from './getEffectiveCount';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';

function scaledTargetAction(action: EffectAction) {
  if (action.type === 'modifyBP') {
    if (
      !action.dynamicCount &&
      typeof action.count !== 'object' &&
      !action.conditionalCount?.length
    )
      return;
    // dynamicCount supplies BP magnitude. count and conditionalCount specify targets.
    return { ...action, dynamicCount: undefined };
  }
  if ((action.type === 'sideline' || action.type === 'reveal') && action.dynamicCount)
    return action;
}

function explicitLimit(
  G: GameState,
  action: NonNullable<ReturnType<typeof scaledTargetAction>>,
  sourceCardId: string,
  playerId: string,
) {
  if (action.type === 'sideline' && action.conditionalRestrictions?.length) {
    return getEffectiveRestrictions(G, action, sourceCardId, playerId, G.activeResolution?.context)
      .maxSelection;
  }
  return (
    action.restrictions?.maxSelection ??
    (action.type === 'modifyBP' ? action.maxSelection : undefined)
  );
}

// Re-evaluate live limits on both pick and confirm. A printed maximum can
// narrow a scaled selection, but cannot authorize additional targets.
export function getScaledSelectionLimit(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  ability: GameState['pendingAbilities'][number]['ability'] | undefined,
): number | undefined {
  const scaled = scaledTargetAction(action);
  if (!scaled) return;
  const count = getEffectiveCount(G, scaled, sourceCardId, playerId);
  const max = explicitLimit(G, scaled, sourceCardId, playerId);
  const special = ability?.timing === 'onTrigger' && ability.triggerType === 'special';
  if (count === undefined) return max ?? 1;
  const ceiling = max ?? (special ? 1 : Infinity);
  return Math.min(ceiling, count === 'all' ? Infinity : Math.max(0, Math.floor(count)));
}
