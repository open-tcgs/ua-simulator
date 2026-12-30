import { GameState } from '@core-types';
import { ResolutionResult } from '../../types';
import { commitTriggers } from '../commitTriggers';
import { resolvePendingAbilityQueue } from '../pendingAbility';
import { advanceCombatLifeTriggerWindow, hasCombatLifeTriggerWork } from './lifeTriggerWindow';
import { finishLethalCombatDamage } from './finishLethalCombatDamage';

type WorkResult = ResolutionResult | 'continue' | null;

function hasQueuedAbilityWork(G: GameState): boolean {
  return G.pendingAbilities.length > 0 || !!G.activeResolution || !!G.pendingPlayCard;
}

function resolveQueuedAbilityWork(G: GameState, playerId: string): WorkResult {
  if (!hasQueuedAbilityWork(G)) return null;

  const result = resolvePendingAbilityQueue(G, playerId);
  if (result.status === 'WAITING_FOR_INPUT' || result.status === 'INVALID') {
    return result;
  }
  return 'continue';
}

function resolveBufferedTriggerWork(G: GameState, playerId: string): WorkResult {
  if (G.triggerBuffer.length === 0) return null;

  const result = commitTriggers(G, playerId);
  if (!result.needsOrdering) return 'continue';

  G.stage = 'orderTriggers';
  return {
    status: 'WAITING_FOR_INPUT',
    stage: 'orderTriggers',
    playerId: result.orderingPlayerId || playerId,
  };
}

function resolveLifeTriggerWindowWork(G: GameState): WorkResult {
  if (!hasCombatLifeTriggerWork(G)) return null;

  const advancement = advanceCombatLifeTriggerWindow(G);
  if (advancement.kind !== 'waiting') return 'continue';

  return {
    status: 'WAITING_FOR_INPUT',
    stage: 'orderTriggers',
    playerId: advancement.playerId,
  };
}

/**
 * Orchestrates the resolution of triggers, typically used in combat
 * (onAttack, whenBlocking, onTrigger/Life revealed).
 *
 * Pattern: commitTriggers() -> check needsOrdering -> resolvePendingAbilityQueue()
 */
export function resolveCombatTriggers(G: GameState, playerId: string): ResolutionResult {
  while (true) {
    if (finishLethalCombatDamage(G)) return { status: 'COMPLETE', playerId };

    // A selected life-trigger group owns the ordinary pending queue until the
    // group and any Raid/When Played/replacement work it creates have drained.
    const queuedResult = resolveQueuedAbilityWork(G, playerId);
    if (queuedResult === 'continue') continue;
    if (queuedResult) return queuedResult;

    // Existing queued observer work remains ahead of the life window, so the
    // normal AP/NAP trigger buffer keeps its historical ordering behavior.
    const bufferedResult = resolveBufferedTriggerWork(G, playerId);
    if (bufferedResult === 'continue') continue;
    if (bufferedResult) return bufferedResult;

    const lifeWindowResult = resolveLifeTriggerWindowWork(G);
    if (lifeWindowResult === 'continue') continue;
    if (lifeWindowResult) return lifeWindowResult;

    return resolvePendingAbilityQueue(G, playerId);
  }
}
