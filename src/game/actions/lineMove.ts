import { GameState, LineMoveAction, ZoneChangeCause } from '@core-types';
import { resolveLineMovementBatch } from '../movement/lineMovementBatch';
import { nanoid } from 'nanoid';
import { getSavedActionResult } from './saveActionResult';
import { executeLineMovementBatch, executeMovement, executeSwap } from '../movement/movement';
import {
  adjustLineCount,
  getLineMoveOption,
  getLineMovePlayerId,
  getSelfLineState,
  getValidLineMoveSourceIds,
  LineMoveOption,
  SimulatedCardState,
} from '../effectResolver/queries/lineMove';
import { ResolverContext, ResolutionResult } from '../effectResolver/types';
import { buildAbilityMoveCause } from './zoneChangeCause';
import {
  bindInterruptedPlacement,
  capturePlacementAction,
} from '../effectResolver/logic/placementActionContinuation';

type LineMoveOutcome = NonNullable<LineMoveAction['lineMoveOutcomes']>[number];

export { getLineMoveOption, getValidLineMoveSourceIds };

function getLineMoveCauseContext(
  ctx: ResolverContext | undefined,
  playerId: string,
): ResolverContext {
  if (ctx?.resolvingPlayerId) return ctx;
  return {
    ...(ctx ?? { executeActions: () => 0 }),
    resolvingPlayerId: playerId,
  };
}

function getOutcomeForSource(
  outcomesBySourceId: Map<string, LineMoveOutcome>,
  sourceId: string,
): LineMoveOutcome | undefined {
  return outcomesBySourceId.get(sourceId);
}

function buildOutcomesBySourceId(
  sourceSet: Set<string>,
  outcomes: LineMoveOutcome[],
): Map<string, LineMoveOutcome> | undefined {
  const outcomesBySourceId = new Map<string, LineMoveOutcome>();

  for (const outcome of outcomes) {
    if (!sourceSet.has(outcome.sourceId)) return undefined;
    if (outcomesBySourceId.has(outcome.sourceId)) return undefined;
    outcomesBySourceId.set(outcome.sourceId, outcome);
  }

  return outcomesBySourceId;
}

function applyMoveOutcome(
  state: SimulatedCardState,
  usedCardIds: Set<string>,
  option: LineMoveOption,
): boolean {
  if (!option.canMove) return false;

  usedCardIds.add(option.sourceId);
  adjustLineCount(state, option.sourceZone, -1);
  adjustLineCount(state, option.destinationZone, 1);
  state.zoneByCardId.set(option.sourceId, option.destinationZone);
  return true;
}

function applySwapOutcome(
  state: SimulatedCardState,
  usedCardIds: Set<string>,
  sourceSet: Set<string>,
  option: LineMoveOption,
  outcome: Extract<LineMoveOutcome, { kind: 'swap' }>,
): boolean {
  if (usedCardIds.has(outcome.partnerId)) return false;
  if (sourceSet.has(outcome.partnerId)) return false;
  if (!option.swapPartnerIds.includes(outcome.partnerId)) return false;

  usedCardIds.add(option.sourceId);
  usedCardIds.add(outcome.partnerId);
  state.zoneByCardId.set(option.sourceId, option.destinationZone);
  state.zoneByCardId.set(outcome.partnerId, option.sourceZone);
  return true;
}

function validateOutcomeForSource(
  G: GameState,
  action: LineMoveAction,
  playerId: string,
  sourceCardId: string,
  sourceSet: Set<string>,
  state: SimulatedCardState,
  usedCardIds: Set<string>,
  outcome: LineMoveOutcome,
  cause: ZoneChangeCause,
): boolean {
  if (usedCardIds.has(outcome.sourceId)) return false;

  const option = getLineMoveOption(
    G,
    action,
    playerId,
    outcome.sourceId,
    sourceCardId,
    state,
    usedCardIds,
    cause,
  );
  if (!option) return false;

  return outcome.kind === 'move'
    ? applyMoveOutcome(state, usedCardIds, option)
    : applySwapOutcome(state, usedCardIds, sourceSet, option, outcome);
}

function createSourceSet(
  sourceIds: string[],
  outcomes: LineMoveOutcome[],
): Set<string> | undefined {
  if (sourceIds.length === 0) return outcomes.length === 0 ? new Set() : undefined;
  if (outcomes.length !== sourceIds.length) return undefined;

  const sourceSet = new Set(sourceIds);
  return sourceSet.size === sourceIds.length ? sourceSet : undefined;
}

function matchesSavedSources(G: GameState, action: LineMoveAction, sources: Set<string>) {
  if (!action.simultaneous) return true;
  const selected = getSavedActionResult(G, action.restrictions?.savedResultKey);
  return (
    selected.length > 0 &&
    selected.length === sources.size &&
    selected.every((id) => sources.has(id))
  );
}

function validateOutcomePayload(
  G: GameState,
  action: LineMoveAction,
  playerId: string,
  sourceCardId: string,
  cause: ZoneChangeCause,
): LineMoveOutcome[] | undefined {
  const sourceIds = action.chosenTargets ?? [];
  const outcomes = action.lineMoveOutcomes ?? [];
  const sourceSet = createSourceSet(sourceIds, outcomes);
  if (!sourceSet || !matchesSavedSources(G, action, sourceSet)) return undefined;
  if (sourceSet.size === 0) return [];

  const outcomesBySourceId = buildOutcomesBySourceId(sourceSet, outcomes);
  if (!outcomesBySourceId) return undefined;

  const linePlayerId = getLineMovePlayerId(G, action, playerId);
  const state = getSelfLineState(G, linePlayerId);
  const usedCardIds = new Set<string>();

  for (const sourceId of sourceIds) {
    const outcome = getOutcomeForSource(outcomesBySourceId, sourceId);
    if (!outcome) return undefined;
    if (
      !validateOutcomeForSource(
        G,
        action,
        linePlayerId,
        sourceCardId,
        sourceSet,
        state,
        usedCardIds,
        outcome,
        cause,
      )
    ) {
      return undefined;
    }
  }

  return sourceIds.map((sourceId) => outcomesBySourceId.get(sourceId)!);
}

function commitLineSwap(
  G: GameState,
  action: LineMoveAction,
  sourceId: string,
  partnerId: string,
  playerId: string,
  cause: ZoneChangeCause,
  ctx?: ResolverContext,
): ResolutionResult | undefined {
  const result = executeSwap(G, {
    cardIds: [sourceId, partnerId],
    cause,
    context: ctx,
    lineMove: { action, playerId },
  });
  return result.kind === 'swapped' ? result.resolution : { status: 'INVALID', playerId };
}

function commitLineMove(
  G: GameState,
  action: LineMoveAction,
  sourceId: string,
  cause: ZoneChangeCause,
  ctx?: ResolverContext,
): ResolutionResult | undefined {
  const placementOwner =
    action.target === 'self' || action.allowFieldReplacement
      ? capturePlacementAction(G, 'lineMove')
      : undefined;
  const result = executeMovement(G, {
    cardId: sourceId,
    destination: { zone: 'otherLine' },
    sourceCardId: cause.sourceCardId,
    context: ctx,
    cause,
  });
  if (result.kind !== 'pending') return undefined;
  if (
    bindInterruptedPlacement(G, placementOwner, sourceId, result.resolution) &&
    action.allowFieldReplacement
  ) {
    G.pendingPlayCard!.requiredMovement = true;
  }
  return result.resolution;
}

function resolveGroupedOutcomes(
  G: GameState,
  action: LineMoveAction,
  outcomes: LineMoveOutcome[],
  linePlayerId: string,
  cause: ZoneChangeCause,
  ctx?: ResolverContext,
): number | ResolutionResult {
  const cardIds = outcomes.flatMap((outcome) =>
    outcome.kind === 'swap' ? [outcome.sourceId, outcome.partnerId] : [outcome.sourceId],
  );
  // Reserve all participants before asking which stationary card should leave.
  const batch = { cardIds, playerId: linePlayerId, removals: [] };
  const owner = capturePlacementAction(G, 'lineMove');
  const result = action.simultaneous
    ? executeLineMovementBatch(G, batch, cause, ctx)
    : resolveLineMovementBatch(G, batch, cause, ctx);
  if (G.pendingPlayCard?.lineMovementBatch) {
    bindInterruptedPlacement(G, owner, G.pendingPlayCard.cardId, result);
  }
  return typeof result === 'number' ? outcomes.length : result;
}

export const lineMoveHandler = (
  G: GameState,
  action: LineMoveAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const movementBatchId = nanoid(8);
  const cause = buildAbilityMoveCause(
    'otherLine',
    sourceCardId,
    movementBatchId,
    getLineMoveCauseContext(ctx, playerId),
  );
  const outcomes = validateOutcomePayload(G, action, playerId, sourceCardId, cause);
  const linePlayerId = getLineMovePlayerId(G, action, playerId);
  if (!outcomes) {
    return {
      status: 'INVALID',
      playerId: linePlayerId,
    };
  }
  if (outcomes.length === 0) return 0;
  if (action.simultaneous || (action.allowFieldReplacement && outcomes.length > 1)) {
    return resolveGroupedOutcomes(G, action, outcomes, linePlayerId, cause, ctx);
  }

  for (const outcome of outcomes) {
    const result =
      outcome.kind === 'move'
        ? commitLineMove(G, action, outcome.sourceId, cause, ctx)
        : commitLineSwap(G, action, outcome.sourceId, outcome.partnerId, linePlayerId, cause, ctx);
    if (result) return result;
  }

  return outcomes.length;
};
