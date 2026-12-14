import { CardAbility, GameState, PendingAbility } from '@core-types';
import { queueAbilityInstance } from '../mutators/queueAbilityInstance';
import { actionNeedsResolution, isInteractiveAction } from './interactiveActions';

function hasInteractiveCost(cost: CardAbility['cost']): boolean {
  return !!(
    cost?.discardRestrictions ||
    cost?.placeFromHandToSideline ||
    cost?.sidelineTarget ||
    typeof cost?.removeFromSidelineToRemoval === 'object'
  );
}

function hasSimultaneousLineMoves(triggers: GameState['triggerBuffer']): boolean {
  const lineBatches = new Set<string>();
  for (const trigger of triggers) {
    const batch = trigger.context?.movementBatchId;
    if (trigger.ability.timing !== 'onLineMoved' || !batch) continue;
    if (lineBatches.has(batch)) return true;
    lineBatches.add(batch);
  }
  return false;
}

function hasSimultaneousPlayedSources(triggers: GameState['triggerBuffer']): boolean {
  const playedSources = triggers
    .filter((trigger) => trigger.ability.timing === 'onPlayed')
    .map((trigger) => trigger.sourceCardId);
  return new Set(playedSources).size > 1;
}

export function needsManualTriggerOrdering(triggers: PendingAbility[]): boolean {
  if (triggers.length <= 1) return false;
  // Abilities from a single card resolve in printed order.
  if (new Set(triggers.map((trigger) => trigger.sourceCardId)).size === 1) return false;
  if (triggers.some((trigger) => trigger.ability.timing === 'onTrigger')) return true;
  if (triggers.some((trigger) => trigger.ability.timing === 'whenRaidedOn')) return true;
  if (hasSimultaneousLineMoves(triggers) || hasSimultaneousPlayedSources(triggers)) return true;

  // A preceding trigger can fill a line and make a phase-end move ask for a replacement.
  return triggers.some(
    (trigger) =>
      trigger.ability.optional ||
      Boolean(trigger.ability.choices?.length) ||
      trigger.ability.actions.some(isInteractiveAction) ||
      (trigger.ability.timing === 'onCombatPhaseEnd' &&
        trigger.ability.actions.some(
          (action) => action.type === 'moveToZone' && actionNeedsResolution(action),
        )) ||
      hasInteractiveCost(trigger.ability.cost),
  );
}

/**
 * Commits buffered triggers to the pending queue.
 * Returns information about whether a player needs to manually order triggers.
 */
export function commitTriggers(
  G: GameState,
  currentPlayerId: string,
): {
  needsOrdering: boolean;
  orderingPlayerId: string | null;
  triggered: boolean;
} {
  if (G.triggerBuffer.length === 0) {
    return { needsOrdering: false, orderingPlayerId: null, triggered: false };
  }

  const activePlayerId = currentPlayerId;
  const inactivePlayerId = activePlayerId === '0' ? '1' : '0';

  const apTriggers = G.triggerBuffer.filter((t) => t.playerId === activePlayerId);
  const napTriggers = G.triggerBuffer.filter((t) => t.playerId === inactivePlayerId);

  if (needsManualTriggerOrdering(apTriggers)) {
    G.triggerBufferPlayerId = activePlayerId;
    return { needsOrdering: true, orderingPlayerId: activePlayerId, triggered: true };
  }

  // AP has 0, 1, or multiple passive. Commit them now so they are in the queue before NAP triggers.
  apTriggers.forEach((t) => queueAbilityInstance(G, t));
  G.triggerBuffer = G.triggerBuffer.filter((t) => t.playerId !== activePlayerId);

  if (needsManualTriggerOrdering(napTriggers)) {
    G.triggerBufferPlayerId = inactivePlayerId;
    return { needsOrdering: true, orderingPlayerId: inactivePlayerId, triggered: true };
  }

  // NAP triggers. Commit them.
  napTriggers.forEach((t) => queueAbilityInstance(G, t));
  G.triggerBuffer = [];
  G.triggerBufferPlayerId = null;

  return {
    needsOrdering: false,
    orderingPlayerId: null,
    triggered: G.pendingAbilities.length > 0,
  };
}
