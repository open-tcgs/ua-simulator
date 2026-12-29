import { carryPlacementOwner } from '../effectResolver/logic/placementSave';
import type { EffectAction, GameState, ZoneChangeCause } from '@core-types';
import type { MoveToZoneAction } from '../../types/actions/moveToZone';
import type { PendingLineMovementBatch } from '../../types/gameState/resolution/pendingPlayCard';
import type { ResolverContext, ResolutionResult } from '../effectResolver/types';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { canMoveAutomaticLineSource } from '../effectResolver/queries/canMoveAutomaticLineSource';
import { getFrontLineLimitForProjectedLines } from '../effectResolver/queries/getFrontLineLimit';
import { getLineMovementBatchSources, executeLineMovementBatch } from './movement';
import { openFieldOverflow } from './placement';
import { reviseResolutionDecision } from '../effectResolver/logic/resolutionDecision';

type ActiveResolution = NonNullable<GameState['activeResolution']>;

type Line = 'frontLine' | 'energyLine';
const lines: Line[] = ['frontLine', 'energyLine'];

function nextDisplacement(G: GameState, batch: PendingLineMovementBatch, cause: ZoneChangeCause) {
  const sources = getLineMovementBatchSources(G, batch.cardIds, batch.playerId, cause);
  if (!sources || sources.length !== batch.cardIds.length) return;
  const field = getPlayerField(G, batch.playerId);
  const stationary = (line: Line) =>
    field[line].filter(
      (card) =>
        !batch.cardIds.includes(card.gameCardId) && !batch.removals.includes(card.gameCardId),
    );
  const outgoing = (line: Line) => sources.filter((source) => source.zone === line);
  const frontLine = [
    ...stationary('frontLine'),
    ...outgoing('energyLine').map((source) => source.card),
  ];
  const energyLine = [
    ...stationary('energyLine'),
    ...outgoing('frontLine').map((source) => source.card),
  ];
  const limits = {
    frontLine: getFrontLineLimitForProjectedLines(G, batch.playerId, frontLine, energyLine),
    energyLine: 4,
  };
  const projections = { frontLine, energyLine };
  for (const line of lines) {
    if (projections[line].length <= limits[line]) continue;
    const incoming = outgoing(line === 'frontLine' ? 'energyLine' : 'frontLine')[0];
    if (!incoming || stationary(line).length === 0) return;
    return {
      kind: 'choose' as const,
      line,
      incoming,
      targets: stationary(line).map((card) => card.gameCardId),
    };
  }
  return { kind: 'commit' as const };
}

function plan(G: GameState, batch: PendingLineMovementBatch, cause: ZoneChangeCause) {
  const next = nextDisplacement(G, batch, cause);
  if (next?.kind !== 'choose') return next;
  const targets = next.targets.filter((targetId) =>
    hasCompletion(G, { ...batch, removals: [...batch.removals, targetId] }, cause),
  );
  return targets.length ? { ...next, targets } : undefined;
}

function hasCompletion(
  G: GameState,
  batch: PendingLineMovementBatch,
  cause: ZoneChangeCause,
): boolean {
  const next = nextDisplacement(G, batch, cause);
  if (!next) return false;
  if (next.kind === 'commit') return true;
  return next.targets.some((targetId) =>
    hasCompletion(G, { ...batch, removals: [...batch.removals, targetId] }, cause),
  );
}

/** A move-or-swap choice cannot displace an additional occupant. */
export function fitsLineMovementBatch(
  G: GameState,
  batch: PendingLineMovementBatch,
  cause: ZoneChangeCause,
): boolean {
  return nextDisplacement(G, batch, cause)?.kind === 'commit';
}

export function canCompleteLineMovementBatch(
  G: GameState,
  batch: PendingLineMovementBatch,
  cause: ZoneChangeCause,
): boolean {
  return batch.cardIds.length === 0 || hasCompletion(G, batch, cause);
}

export function getSimultaneousMoveIds(
  G: GameState,
  action: MoveToZoneAction,
  targets: string[],
  playerId: string,
  sourceCardId?: string,
): string[] | undefined {
  if (!action.includeSource || targets.length === 0) return targets;
  if (sourceCardId && canMoveAutomaticLineSource(G, playerId, sourceCardId)) {
    return [...targets, sourceCardId];
  }
}

export function canConfirmSimultaneousLineMove(
  G: GameState,
  source: Pick<ActiveResolution, 'playerId' | 'sourceCardId' | 'ability'>,
  action: EffectAction,
  targets: string[],
): boolean {
  if (action.type !== 'moveToZone' || !action.simultaneous) return true;
  const { playerId, sourceCardId } = source;
  if (!playerId) return false;
  const cardIds = getSimultaneousMoveIds(G, action, targets, playerId, sourceCardId);
  if (!cardIds) return false;
  return canCompleteLineMovementBatch(
    G,
    { cardIds, playerId, removals: [] },
    {
      category: 'ability',
      sourceCardId: source.sourceCardId,
      sourcePlayerId: source.playerId,
      sourceAbilityId: source.ability?.id,
      timing: source.ability?.timing,
    },
  );
}

export function getLineBatchReplacementTargets(G: GameState): string[] | undefined {
  const pending = G.pendingPlayCard;
  if (!pending?.lineMovementBatch || !pending.zoneChangeCause) return;
  const next = plan(G, pending.lineMovementBatch, pending.zoneChangeCause);
  return next?.kind === 'choose' && next.line === pending.targetZone ? next.targets : [];
}

export function resolveLineMovementBatch(
  G: GameState,
  batch: PendingLineMovementBatch,
  cause: ZoneChangeCause,
  context?: ResolverContext,
): number | ResolutionResult {
  const next = plan(G, batch, cause);
  if (!next) return { status: 'INVALID', playerId: batch.playerId };
  if (next.kind === 'commit') {
    return executeLineMovementBatch(G, batch, cause, context);
  }
  const previous = G.pendingPlayCard;
  const result = openFieldOverflow(
    G,
    next.incoming.card.gameCardId,
    next.line,
    next.incoming,
    cause,
  );
  const pending = G.pendingPlayCard!;
  pending.lineMovementBatch = batch;
  carryPlacementOwner(G, previous);
  if (previous?.resolutionDecision) {
    pending.resolutionDecision = reviseResolutionDecision(previous.resolutionDecision);
  }
  return result;
}
