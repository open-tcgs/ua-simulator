import { CardRestrictions, EffectAction, GameState } from '@core-types';
import { conditionsMet } from './conditions';
import { findCardById } from './findCardById';
import { resolveDynamicValue } from './resolveDynamicValue';
import { hasActionField } from './actionLike';
import { TriggerContext } from '../types';
import { applyBpRangeModifiers } from '../bpRangeModifiers';
import { isInteractiveAction } from '../logic/interactiveActions';

function applyConditionalRestrictions(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  base: CardRestrictions,
  context?: TriggerContext,
): CardRestrictions {
  if (!hasActionField(action, 'conditionalRestrictions') || !action.conditionalRestrictions)
    return base;
  let r = { ...base };
  for (const item of action.conditionalRestrictions) {
    if (item.conditions?.length && conditionsMet(G, item, sourceCardId, playerId, context)) {
      r = { ...r, ...item.restrictions };
    }
  }
  return r;
}

function applyDynamicSidelineBp(
  G: GameState,
  action: EffectAction,
  current: CardRestrictions,
): CardRestrictions {
  if (
    action.type !== 'sideline' ||
    !action.dynamicValue ||
    action.dynamicValue.source !== 'lastMovedCard'
  )
    return current;

  const lastMovedCardId = G.activeResolution?.lastMovedCardId;
  if (!lastMovedCardId) return current;

  const lastMovedCard = findCardById(G, lastMovedCardId);
  if (!lastMovedCard) return current;

  const dynamicVal = resolveDynamicValue(
    lastMovedCard,
    action.dynamicValue.attribute,
    action.dynamicValue.multiplier,
  );
  return { ...current, bpMax: dynamicVal };
}

function applyLastMovedCardRestrictions(G: GameState, current: CardRestrictions): CardRestrictions {
  if (current.cardId === undefined) return current;

  const lastMovedCardId = G.activeResolution?.lastMovedCardId;
  const cardIds = Array.isArray(current.cardId) ? current.cardId : [current.cardId];
  if (!cardIds.includes('lastMovedCard')) return current;
  if (!lastMovedCardId) return current;

  const resolvedCardIds = cardIds.map((cardId) =>
    cardId === 'lastMovedCard' ? lastMovedCardId : cardId,
  );
  return {
    ...current,
    cardId:
      Array.isArray(current.cardId) || resolvedCardIds.length !== 1
        ? resolvedCardIds
        : resolvedCardIds[0],
  };
}

function applySidelinedByTriggerBatchRestrictions(
  G: GameState,
  current: CardRestrictions,
  context?: TriggerContext,
): CardRestrictions {
  const cardIds = getRestrictionCardIds(current);
  if (!cardIds.includes('sidelinedByTriggerBatch')) return current;

  const triggerContext = context ?? G.activeResolution?.context;
  const batchContext = getBatchRestrictionContext(triggerContext);
  if (!batchContext) return current;

  const matchingCardIds = getSidelinedByBatchIds(G, batchContext);

  const resolvedCardIds = cardIds.flatMap((cardId) =>
    cardId === 'sidelinedByTriggerBatch' ? matchingCardIds : [cardId],
  );

  return {
    ...current,
    cardId:
      Array.isArray(current.cardId) || resolvedCardIds.length !== 1
        ? resolvedCardIds
        : resolvedCardIds[0],
  };
}

function getRestrictionCardIds(restrictions: CardRestrictions): string[] {
  if (restrictions.cardId === undefined) return [];
  return Array.isArray(restrictions.cardId) ? restrictions.cardId : [restrictions.cardId];
}

function getBatchRestrictionContext(
  triggerContext?: TriggerContext,
): { movementBatchId: string; sourceCardId: string; playerId: string } | undefined {
  if (!triggerContext) return undefined;
  const movementBatchId = getTriggerMovementBatchId(triggerContext);
  const sourceCardId = getTriggerSourceCardId(triggerContext);
  const playerId = triggerContext?.playerId;
  if (!movementBatchId || !sourceCardId || !playerId) return undefined;
  return { movementBatchId, sourceCardId, playerId };
}

function getTriggerMovementBatchId(triggerContext: TriggerContext): string | undefined {
  return triggerContext.movementBatchId ?? triggerContext.zoneChangeCause?.movementBatchId;
}

function getTriggerSourceCardId(triggerContext: TriggerContext): string | undefined {
  return triggerContext.zoneChangeCause?.sourceCardId ?? triggerContext.causeCardId;
}

function getSidelinedByBatchIds(
  G: GameState,
  batchContext: { movementBatchId: string; sourceCardId: string; playerId: string },
): string[] {
  return G.turnHistory.events
    .filter(
      (event): event is Extract<(typeof G.turnHistory.events)[number], { type: 'movedToZone' }> =>
        event.type === 'movedToZone' &&
        event.from === 'hand' &&
        event.to === 'sidelined' &&
        event.playerId === batchContext.playerId &&
        event.zoneChangeCause?.movementBatchId === batchContext.movementBatchId &&
        event.zoneChangeCause?.sourceCardId === batchContext.sourceCardId,
    )
    .map((event) => event.cardId);
}

/**
 * Merges only conditional restriction overrides onto the action's base
 * restrictions, without applying runtime BP-range modifiers or dynamic bounds.
 */
export function resolveConditionalRestrictions(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): CardRestrictions {
  const baseRestrictions = hasActionField(action, 'restrictions') ? action.restrictions || {} : {};
  return applyConditionalRestrictions(G, action, sourceCardId, playerId, baseRestrictions, context);
}

export function getEffectiveRestrictions(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): CardRestrictions {
  const withConditional = resolveConditionalRestrictions(
    G,
    action,
    sourceCardId,
    playerId,
    context,
  );
  const withDynamicBp = applyDynamicSidelineBp(G, action, withConditional);
  const withLastMoved = applyLastMovedCardRestrictions(G, withDynamicBp);
  const withBatch = applySidelinedByTriggerBatchRestrictions(G, withLastMoved, context);
  return isInteractiveAction(action)
    ? applyBpRangeModifiers(G, withBatch, playerId, sourceCardId)
    : withBatch;
}
