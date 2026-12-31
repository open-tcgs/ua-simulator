import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { offerBpReplacement } from '../movement/replacements';
import { GameState, ModifyBPAction, PendingMoveReplacement } from '@core-types';
import { recordResolvedBp } from '../attributes/recordResolvedBp';
import {
  findCardById,
  findCardContainer,
  checkRestrictions,
  conditionsMet,
  getEffectiveActionValue,
  resolveTargetIds,
  isAreaTarget,
  getTurnPlayerId,
} from '../effectResolver/queries';
import { isTargetProtected } from '../effectResolver/queries/isTargetProtected';
import { getPositiveFieldCardIds, isZeroBpFieldCharacter } from '../effectResolver/queries/fieldBp';
import { continueBpRetirement } from './retireZeroBp';
import { ResolutionResult, ResolverContext } from '../effectResolver/types';

interface BPChangeResult {
  increasedEvent?: {
    targetId: string;
    targetOwnerId: string;
  };
  decreasedEvent?: {
    targetId: string;
    targetOwnerId: string;
  };
}

function resolveModifyBPTargetIds(
  G: GameState,
  action: ModifyBPAction,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): string[] {
  const targetIds = resolveTargetIds(
    G,
    action,
    sourceCardId,
    playerId,
    action.target === 'triggeringCard' ? ctx?.triggerContext : undefined,
  );
  return targetIds.length === 0 && !action.target ? [sourceCardId] : targetIds;
}

function eligibleBpTarget(
  G: GameState,
  action: ModifyBPAction,
  targetId: string,
  sourceCardId: string,
  playerId: string,
  amount: number,
) {
  const card = findCardById(G, targetId);
  if (!card) return;
  const isArea = isAreaTarget(action.target);
  if (
    isTargetProtected(
      G,
      card,
      sourceCardId,
      playerId,
      'modifyBP',
      undefined,
      'ability',
      undefined,
      isArea,
      amount,
    )
  )
    return;
  return checkRestrictions(G, card, action, sourceCardId, playerId) ? card : undefined;
}

function applyBPChange(
  G: GameState,
  action: ModifyBPAction,
  targetId: string,
  sourceCardId: string,
  playerId: string,
  amount: number,
  ctx?: ResolverContext,
): BPChangeResult {
  const card = eligibleBpTarget(G, action, targetId, sourceCardId, playerId, amount);
  if (!card) return {};

  recordResolvedBp(G, {
    targetCardId: card.gameCardId,
    sourceCardId,
    sourceAbilityId: ctx?.sourceAbilityId,
    playerId,
    amount,
    duration:
      action.duration === 'attack' || action.duration === 'untilStartOfNextTurn'
        ? action.duration
        : 'turn',
  });

  return {
    increasedEvent: buildBPIncreasedEvent(G, targetId, resolveCardDefinition(card).type, amount),
    decreasedEvent: buildBPDecreasedEvent(G, targetId, resolveCardDefinition(card).type, amount),
  };
}

function buildBPIncreasedEvent(
  G: GameState,
  targetId: string,
  cardType: string | undefined,
  amount: number,
): BPChangeResult['increasedEvent'] {
  if (amount <= 0 || cardType !== 'character') return undefined;
  const container = findCardContainer(G, targetId);
  if (!container) return undefined;
  return { targetId, targetOwnerId: container.playerId };
}

function buildBPDecreasedEvent(
  G: GameState,
  targetId: string,
  cardType: string | undefined,
  amount: number,
): BPChangeResult['decreasedEvent'] {
  if (amount >= 0 || cardType !== 'character') return undefined;
  const container = findCardContainer(G, targetId);
  if (!container) return undefined;
  return { targetId, targetOwnerId: container.playerId };
}

function applyModifyBPToTargets(
  G: GameState,
  action: ModifyBPAction,
  targetIds: string[],
  sourceCardId: string,
  playerId: string,
  amount: number,
  ctx?: ResolverContext,
) {
  const increasedEvents: NonNullable<BPChangeResult['increasedEvent']>[] = [];
  const decreasedEvents: NonNullable<BPChangeResult['decreasedEvent']>[] = [];

  for (const targetId of targetIds) {
    const change = applyBPChange(G, action, targetId, sourceCardId, playerId, amount, ctx);
    if (change.increasedEvent) increasedEvents.push(change.increasedEvent);
    if (change.decreasedEvent) decreasedEvents.push(change.decreasedEvent);
  }

  recordBPIncreasedEvents(G, increasedEvents, sourceCardId, playerId, amount, ctx);
  recordBPDecreasedEvents(G, decreasedEvents, sourceCardId, playerId, amount, ctx);
  return decreasedEvents.map(({ targetId }) => targetId);
}

function recordBPIncreasedEvents(
  G: GameState,
  increasedEvents: Array<{ targetId: string; targetOwnerId: string }>,
  sourceCardId: string,
  sourcePlayerId: string,
  amount: number,
  ctx?: ResolverContext,
): void {
  for (const event of increasedEvents) {
    G.turnHistory.events.push({
      type: 'bpIncreased',
      cardId: event.targetId,
      playerId: event.targetOwnerId,
      sourceCardId,
      sourcePlayerId,
      amount,
      correlationId: ctx?.triggerContext?.correlationId,
    });
  }
}

function recordBPDecreasedEvents(
  G: GameState,
  decreasedEvents: Array<{ targetId: string; targetOwnerId: string }>,
  sourceCardId: string,
  sourcePlayerId: string,
  amount: number,
  ctx?: ResolverContext,
): void {
  for (const event of decreasedEvents) {
    G.turnHistory.events.push({
      type: 'bpDecreased',
      cardId: event.targetId,
      playerId: event.targetOwnerId,
      sourceCardId,
      sourcePlayerId,
      amount: Math.abs(amount),
      correlationId: ctx?.triggerContext?.correlationId,
    });
  }
}

function resolveBPDuration(
  G: GameState,
  action: ModifyBPAction,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): ModifyBPAction {
  const override = action.conditionalDuration?.find((branch) =>
    conditionsMet(G, branch, sourceCardId, playerId, ctx?.triggerContext),
  );
  return override ? { ...action, duration: override.duration } : action;
}

export const modifyBPHandler = (
  G: GameState,
  action: ModifyBPAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const value =
    getEffectiveActionValue(G, action, sourceCardId, playerId, ctx?.triggerContext) ??
    action.amount ??
    lastCount;

  const targetIds = resolveModifyBPTargetIds(G, action, sourceCardId, playerId, ctx);
  const amount = Number(value);
  if (!Number.isFinite(amount)) return action.resultCountMode === 'preserve' ? lastCount : 0;

  const resolvedAction = resolveBPDuration(G, action, sourceCardId, playerId, ctx);
  return continueBpChange(
    G,
    {
      action: resolvedAction,
      targetIds,
      nextIndex: 0,
      sourceCardId,
      playerId,
      amount,
      lastCount,
      sourceAbilityId: ctx?.sourceAbilityId,
    },
    ctx,
  );
};

function nextBpReplacement(
  G: GameState,
  change: NonNullable<PendingMoveReplacement['bpChange']>,
  ctx: ResolverContext,
) {
  const { action: resolvedAction, targetIds, sourceCardId, playerId, amount } = change;
  if (amount < 0 && G.activeResolution) {
    for (let i = change.nextIndex; i < targetIds.length; i++) {
      const id = targetIds[i];
      if (!eligibleBpTarget(G, resolvedAction, id, sourceCardId, playerId, amount)) continue;
      const offer = offerBpReplacement(G, id, { ...change, nextIndex: i + 1 }, ctx);
      if (offer) return offer;
    }
  }
}

function remainingBpTargets(G: GameState, change: NonNullable<PendingMoveReplacement['bpChange']>) {
  const { targetIds, targetLocations } = change;
  if (!targetLocations) return targetIds;
  // Keep the original selection order and never add newly eligible cards.
  return targetIds.filter((id) => {
    const original = targetLocations[id];
    const current = findCardContainer(G, id);
    return original && current?.playerId === original.playerId && current.zone === original.zone;
  });
}

export function continueBpChange(
  G: GameState,
  change: NonNullable<PendingMoveReplacement['bpChange']>,
  ctx: ResolverContext = {
    triggerContext: G.activeResolution?.context,
    sourceAbilityId: change.sourceAbilityId,
  },
): number | ResolutionResult {
  const { action: resolvedAction, sourceCardId, playerId, amount, lastCount } = change;
  const offer = nextBpReplacement(G, change, ctx);
  if (offer) return offer;
  const targetIds = remainingBpTargets(G, change);
  const decreasedIds = applyModifyBPToTargets(
    G,
    resolvedAction,
    targetIds,
    sourceCardId,
    playerId,
    amount,
    ctx,
  );
  const resultCount = getFixedResultCount(resolvedAction, targetIds.length, lastCount);
  const turnPlayerId = getTurnPlayerId(G, ctx?.triggerContext) ?? G.turnPlayerId;
  if (!decreasedIds.some((id) => isZeroBpFieldCharacter(G, id, turnPlayerId))) {
    return resultCount ?? 0;
  }

  return continueBpRetirement(
    G,
    {
      actionType: 'modifyBP',
      remainingTargetIds: [],
      runningCount: 0,
      resultCount,
      playerId,
      sourceCardId,
      bpRetirement: {
        candidateIds: [...new Set([...decreasedIds, ...getPositiveFieldCardIds(G, turnPlayerId)])],
        countedTargetIds: decreasedIds,
        turnPlayerId,
      },
    },
    0,
    ctx,
  );
}

function getFixedResultCount(action: ModifyBPAction, targetCount: number, lastCount: number) {
  if (action.resultCountMode === 'preserve') return lastCount;
  if (action.resultCountMode !== 'bpReductionToZero') return targetCount;
}
