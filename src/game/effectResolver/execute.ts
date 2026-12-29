import { placementSuspension } from './logic/placementSave';
import { validPlacementSuspension } from './logic/placementActionContinuation';
import { EffectAction, GameEvent, GameState } from '@core-types';
import type { AbilityTiming } from '../../types/abilities/timing';
import { logger } from '@engine/utils';
import { conditionsMet, withRecordedAbilityTargetChoices } from './queries';
import { actionHandlers } from '../actions';
import { compare } from './compare';
import { conditionalTargetEffect } from './queries/conditionalTargetEffect';
import { TriggerContext, ResolutionResult, ResolverContext } from './types';
import { triggerAbilities } from './logic/triggerAbility/triggerAbilities';
import type { ActionForType, TypedActionHandler } from '../actions/types';
import {
  getActiveBpRangeModifiers,
  getBpRangeTargetSide,
  hasBpRangeRestriction,
  retainInterruptedBpRangeUse,
} from './bpRangeModifiers';
import { consumeOperationEffectUses } from './operationFieldEffects';
import { getEffectiveRestrictions } from './queries';
import { hasActionField } from './queries/actionLike';
import { assignedTargetGroups } from './queries/targetGroups';
import { isInteractiveAction } from './logic/interactiveActions';
import { trackMovementEvent } from './mutators/trackMovementEvent';

// Compare authored action data across serialization, ignoring object key order.
function actionKey(actions: EffectAction[]): string {
  return JSON.stringify(actions, (_, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, record[key]]),
    );
  });
}

function matchesRetry(
  G: GameState,
  owner: NonNullable<ReturnType<typeof placementSuspension>>,
  actions: EffectAction[],
  sourceCardId: string,
  playerId: string,
  actionIndex?: number,
): boolean {
  const active = G.activeResolution!;
  if (sourceCardId !== owner.sourceCardId || playerId !== owner.resolverPlayerId) return false;
  if (!validPlacementSuspension(G, owner)) return false;
  const authored = active.ability!.actions;
  if (actions.length !== 1)
    return (
      actionIndex === undefined &&
      actions.length === authored.length &&
      actionKey(actions) === actionKey(authored)
    );
  return matchesSingleAction(authored, actions[0], owner, actionIndex);
}

function matchesSingleAction(
  authored: EffectAction[],
  action: EffectAction,
  owner: NonNullable<ReturnType<typeof placementSuspension>>,
  requestedIndex?: number,
): boolean {
  const { actionIndex: ownerIndex, chosenTargets } = owner;
  if (requestedIndex !== undefined && requestedIndex !== ownerIndex) return false;
  const original = authored[ownerIndex];
  const executed = { ...original };
  if (chosenTargets) executed.chosenTargets = chosenTargets;
  const executedKey = actionKey([executed]);
  if (actionKey([action]) !== executedKey) return false;
  if (requestedIndex !== undefined) return true;
  // Another slot can match either the authored action or its confirmed selection.
  const keys = new Set([actionKey([original]), executedKey]);
  return !authored.some(
    (candidate, index) => index !== ownerIndex && keys.has(actionKey([candidate])),
  );
}

// triggerAbility selects copies by prefix. Only accept the selector actually
// recorded on this activation, since a fresh lookup can match several copies.
function matchesRetryAbility(G: GameState, abilityId?: string, requested?: string): boolean {
  if (requested === undefined || requested === abilityId) return true;
  return (
    !!requested &&
    requested === G.activeResolution?.context?.specificAbilityId &&
    !!abilityId?.startsWith(requested)
  );
}

function placementRetry(
  G: GameState,
  actions: EffectAction[],
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
  actionIndex?: number,
): ResolutionResult | undefined {
  const pending = G.pendingPlayCard;
  const owner = placementSuspension(G);
  if (!owner) return;
  if (!matchesRetryAbility(G, owner.abilityId, context?.specificAbilityId))
    return { status: 'INVALID', playerId };
  if (!pending || !matchesRetry(G, owner, actions, sourceCardId, playerId, actionIndex))
    return { status: 'INVALID', playerId };
  return {
    status: 'WAITING_FOR_INPUT',
    stage: pending.targetZone ? 'pickFieldReplacement' : 'resolveAbilities',
    playerId: pending.playerId,
  };
}

/** actionIndex identifies a single authored action and is never inherited by nested actions. */
export function executeActions(
  G: GameState,
  actions: EffectAction[],
  sourceCardId: string,
  playerId: string,
  initialCount: number = 0,
  context?: TriggerContext,
  actionIndex?: number,
): number | ResolutionResult {
  const blocked = placementRetry(G, actions, sourceCardId, playerId, context, actionIndex);
  if (blocked) return blocked;
  let lastActionResultCount = initialCount;
  let actionContext = context;

  const handlerContext = clearExecutionScopedContext(context);
  const { sourceAbilityId, sourceTiming } = resolveSourceAbilityDetails(G, context);
  const ctx: ResolverContext = {
    executeActions: (g, acts, src, pid, init) =>
      executeActions(g, acts, src, pid, init, handlerContext),
    triggerContext: handlerContext,
    resolvingPlayerId: playerId,
    sourceAbilityId,
    sourceTiming,
  };

  // Process any pending events (e.g. from costs paid before executeActions was called)
  processEventsForTriggers(G, ctx);

  for (const action of actions) {
    if (!action?.type) continue;

    // Check conditions
    if (
      !shouldExecuteAction(G, action, sourceCardId, playerId, lastActionResultCount, actionContext)
    ) {
      actionContext = clearExecutionScopedContext(actionContext);
      continue;
    }

    const result = runActionHandler(
      G,
      conditionalTargetEffect(G, action, playerId, sourceCardId, actionContext),
      sourceCardId,
      playerId,
      lastActionResultCount,
      handlerContext,
    );
    actionContext = clearExecutionScopedContext(actionContext);
    if (typeof result === 'object' && 'status' in result) {
      retainPlacementSelection(G, action);
      return result;
    }
    lastActionResultCount = result;
  }

  return lastActionResultCount;
}

function retainPlacementSelection(G: GameState, action: EffectAction): void {
  const owner = G.activeResolution?.suspendedPlacement;
  if (owner?.actionType === action.type && action.chosenTargets && !owner.chosenTargets) {
    owner.chosenTargets = [...action.chosenTargets];
  }
}

function clearExecutionScopedContext(
  context: TriggerContext | undefined,
): TriggerContext | undefined {
  if (!context?.lastChosenConditionTargetIds) return context;
  const nextContext = { ...context };
  delete nextContext.lastChosenConditionTargetIds;
  return nextContext;
}

function resolveSourceAbilityDetails(
  G: GameState,
  context?: TriggerContext,
): { sourceAbilityId?: string; sourceTiming?: AbilityTiming } {
  const resolvingAbility = G.activeResolution?.ability;
  const sourceAbilityId = context?.specificAbilityId ?? resolvingAbility?.id;
  const sourceTiming =
    (resolvingAbility && resolvingAbility.id === sourceAbilityId
      ? resolvingAbility.timing
      : undefined) ?? resolvingAbility?.timing;
  return { sourceAbilityId, sourceTiming };
}

function shouldExecuteAction(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  lastActionResultCount: number,
  context?: TriggerContext,
): boolean {
  if (action.executeIfCount) {
    if (
      !compare(lastActionResultCount, action.executeIfCount.operator, action.executeIfCount.value)
    ) {
      return false;
    }
  }

  if (!conditionsMet(G, action, sourceCardId, playerId, context)) {
    return false;
  }

  return true;
}

function createActionResolverContext(
  G: GameState,
  context: TriggerContext | undefined,
  playerId: string,
): ResolverContext {
  const { sourceAbilityId, sourceTiming } = resolveSourceAbilityDetails(G, context);
  return {
    executeActions: (g, actions, sourceCardId, nestedPlayerId, initialCount) =>
      executeActions(g, actions, sourceCardId, nestedPlayerId, initialCount, context),
    triggerContext: context,
    resolvingPlayerId: playerId,
    sourceAbilityId,
    sourceTiming,
  };
}

function runActionHandler(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  lastActionResultCount: number,
  context?: TriggerContext,
): number | ResolutionResult {
  const actionType = action.type as keyof typeof actionHandlers;
  const handler = actionHandlers[actionType] as
    | TypedActionHandler<ActionForType<typeof actionType>>
    | undefined;
  if (!handler) {
    logger.warn(`executeActions: unhandled action type "${action.type}"`);
    return lastActionResultCount;
  }

  logger.debug(`[ACTION] Executing ${action.type} for source ${sourceCardId}`);
  const eventCountBefore = G.turnHistory.events.length;

  const ctx = createActionResolverContext(G, context, playerId);

  const rangeModifiers = quoteBpRangeModifiersForAction(G, action, sourceCardId, playerId, context);
  const result = withRecordedAbilityTargetChoices(G, action, sourceCardId, playerId, () =>
    handler(
      G,
      action as ActionForType<typeof actionType>,
      sourceCardId,
      playerId,
      lastActionResultCount,
      ctx,
    ),
  );

  settleBpRangeUsesForAction(G, playerId, rangeModifiers, result);

  processEventsForTriggers(G, ctx);

  if (G.activeResolution) {
    // Always track movement if events were generated, even for interactive interrupts
    if (action.type !== 'moveToZone') {
      updateMovementTracking(G, eventCountBefore, G.turnHistory.events.length);
    }

    if (typeof result === 'number') {
      G.activeResolution.lastActionResultCount = result;

      // Critical: If some cards were left in the revealed buffer,
      // we must interrupt for reordering BEFORE continuing to the next action.
      if ((G.activeResolution?.revealedCards?.length ?? 0) > 0) {
        return { status: 'WAITING_FOR_INPUT', stage: 'orderDeckCards', playerId };
      }
    }
  }

  return result;
}

function quoteBpRangeModifiersForAction(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
) {
  if (!action.chosenTargets?.length || !isInteractiveAction(action)) return [];
  const modifiers = getActiveBpRangeModifiers(G, playerId).filter(
    (modifier) => modifier.useLimit !== 'unlimited',
  );
  if (modifiers.length === 0) return modifiers;
  // The handler may move the chosen card, so capture its side before dispatch.
  const targets = action.chosenTargets;
  let qualifying = targets;
  if (hasActionField(action, 'targetGroups') && action.targetGroups?.length) {
    const groups = assignedTargetGroups(G, action, sourceCardId, playerId, targets);
    qualifying = targets.filter((_, index) =>
      hasBpRangeRestriction(groups?.[index]?.restrictions ?? {}),
    );
  } else if (
    !hasBpRangeRestriction(getEffectiveRestrictions(G, action, sourceCardId, playerId, context))
  ) {
    return [];
  }
  if (!qualifying.length) return [];
  return modifiers.filter(
    (effect) =>
      !effect.targetField ||
      effect.targetField === 'any' ||
      qualifying.some((id) => getBpRangeTargetSide(G, playerId, id) === effect.targetField),
  );
}

function settleBpRangeUsesForAction(
  G: GameState,
  playerId: string,
  modifiers: ReturnType<typeof getActiveBpRangeModifiers>,
  result: number | ResolutionResult,
): void {
  if (typeof result === 'number') {
    consumeOperationEffectUses(G, modifiers);
  } else if (result.status === 'WAITING_FOR_INPUT') {
    retainInterruptedBpRangeUse(G, playerId, modifiers);
  }
}

/** Resuming a suspended handler bypasses runActionHandler, but its events
 * must still be dispatched before the resolver advances to the next action. */
export function dispatchResumedActionEvents(G: GameState, playerId: string): void {
  processEventsForTriggers(
    G,
    createActionResolverContext(G, G.activeResolution?.context, playerId),
  );
}

function processEventsForTriggers(G: GameState, ctx?: ResolverContext) {
  const startIdx = G.turnHistory.processedEventCount;
  const endIdx = G.turnHistory.events.length;

  logger.debug(`[EVENT_BUS] processEventsForTriggers: startIdx=${startIdx}, endIdx=${endIdx}`);

  if (startIdx >= endIdx) return;

  // Update count BEFORE loop to prevent recursive calls from re-processing the same events
  G.turnHistory.processedEventCount = endIdx;

  for (let i = startIdx; i < endIdx; i++) {
    const event = G.turnHistory.events[i];
    logger.debug(`[EVENT_BUS] Processing event ${i}: ${event.type}`);
    triggerFromEvent(G, event, ctx);
  }
}

function triggerFromEvent(G: GameState, event: GameEvent, ctx?: ResolverContext): void {
  if (event.type === 'cardRested') {
    triggerAbilities(
      G,
      'onResting',
      {
        playerId: event.playerId,
        triggeringCardId: event.cardId,
        causeCardId: event.causeCardId,
        reason: event.reason,
        phase: event.phase,
        zoneChangeCause: event.zoneChangeCause,
      },
      ctx,
    );
  } else if (event.type === 'abilityTargetChosen') {
    triggerAbilities(
      G,
      'onChosenByAbility',
      {
        playerId: event.targetPlayerId,
        triggeringCardId: event.targetCardId,
        targetCardId: event.targetCardId,
        causeCardId: event.sourceCardId,
        turnPlayerId: event.sourcePlayerId,
      },
      ctx,
    );
  } else if (event.type === 'bpIncreased') {
    triggerBPIncreasedAbilities(G, event, ctx);
  } else if (event.type === 'bpDecreased') {
    triggerBPDecreasedAbilities(G, event, ctx);
  }
}

function triggerBPIncreasedAbilities(
  G: GameState,
  event: Extract<GameEvent, { type: 'bpIncreased' }>,
  ctx?: ResolverContext,
): void {
  triggerAbilities(
    G,
    'bpIncreased',
    {
      playerId: event.playerId,
      turnPlayerId: getActiveTurnPlayerId(G, event.sourcePlayerId),
      triggeringCardId: event.cardId,
      targetCardId: event.cardId,
      causeCardId: event.sourceCardId,
      bpChangeSourceCardId: event.sourceCardId,
      bpChangeSourcePlayerId: event.sourcePlayerId,
      bpChangeAmount: event.amount,
      bpChangeKind: 'increase',
      reason: 'ability',
      correlationId: event.correlationId,
    },
    ctx,
  );
}

function triggerBPDecreasedAbilities(
  G: GameState,
  event: Extract<GameEvent, { type: 'bpDecreased' }>,
  ctx?: ResolverContext,
): void {
  triggerAbilities(
    G,
    'bpDecreased',
    {
      playerId: event.playerId,
      turnPlayerId: getActiveTurnPlayerId(G, event.sourcePlayerId),
      triggeringCardId: event.cardId,
      targetCardId: event.cardId,
      causeCardId: event.sourceCardId,
      bpChangeSourceCardId: event.sourceCardId,
      bpChangeSourcePlayerId: event.sourcePlayerId,
      bpChangeAmount: event.amount,
      bpChangeKind: 'decrease',
      reason: 'ability',
      correlationId: event.correlationId,
    },
    ctx,
  );
}

function getActiveTurnPlayerId(G: GameState, fallbackPlayerId: string): string {
  return (
    G.activeResolution?.turnPlayerId ??
    G.activeResolution?.playerId ??
    G.playerId ??
    fallbackPlayerId
  );
}

function findLastMovedToZoneEvent(
  events: GameEvent[],
  eventCountBefore: number,
  eventCountAfter: number,
): GameEvent | undefined {
  for (let i = eventCountAfter - 1; i >= eventCountBefore; i--) {
    const event = events[i];
    if (event.type === 'movedToZone' && event.zoneChangeCause?.category !== 'rule') {
      return event;
    }
  }
  return undefined;
}

function findLastSidelinedEvent(
  events: GameEvent[],
  eventCountBefore: number,
  eventCountAfter: number,
): GameEvent | undefined {
  for (let i = eventCountAfter - 1; i >= eventCountBefore; i--) {
    const event = events[i];
    if (event.type === 'sidelined' && event.zoneChangeCause?.category !== 'rule') {
      return event;
    }
  }
  return undefined;
}

export function updateMovementTracking(
  G: GameState,
  eventCountBefore: number,
  eventCountAfter: number,
) {
  if (eventCountAfter <= eventCountBefore || !G.activeResolution) return;

  const movedEvent = findLastMovedToZoneEvent(
    G.turnHistory.events,
    eventCountBefore,
    eventCountAfter,
  );
  if (movedEvent) {
    trackMovementEvent(G, movedEvent);
    return;
  }

  const sidelinedEvent = findLastSidelinedEvent(
    G.turnHistory.events,
    eventCountBefore,
    eventCountAfter,
  );
  if (sidelinedEvent) trackMovementEvent(G, sidelinedEvent);
}
