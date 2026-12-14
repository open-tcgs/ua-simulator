import type { GameState, PendingAbility } from '@core-types';
import { queueAbilityInstance } from '../mutators/queueAbilityInstance';
import type { ResolutionResult } from '../types';
import { needsManualTriggerOrdering } from './commitTriggers';

export function queuePlayedTriggerGroups(
  G: GameState,
  triggers: PendingAbility[],
  turnPlayerId: string,
): void {
  const groups = [
    triggers.filter((trigger) => trigger.playerId === turnPlayerId),
    triggers.filter((trigger) => trigger.playerId !== turnPlayerId),
  ];
  for (const group of groups) {
    if (needsManualTriggerOrdering(group)) group[0].playTriggerOrderSize = group.length;
    for (const trigger of group) queueAbilityInstance(G, trigger);
  }
}

export function openQueuedPlayTriggerOrder(G: GameState): ResolutionResult | undefined {
  if (!G.suspendedTriggerBuffer && !G.activeResolution) {
    const first = G.pendingAbilities[0];
    if (first?.playTriggerOrderSize) {
      G.suspendedTriggerBuffer = { triggers: G.triggerBuffer, playerId: G.triggerBufferPlayerId };
      G.triggerBuffer = G.pendingAbilities.splice(0, first.playTriggerOrderSize);
      G.triggerBufferPlayerId = first.playerId;
      delete first.playTriggerOrderSize;
    }
  }
  if (G.suspendedTriggerBuffer && G.triggerBufferPlayerId) {
    return {
      status: 'WAITING_FOR_INPUT',
      stage: 'orderTriggers',
      playerId: G.triggerBufferPlayerId,
    };
  }
}

export function commitOrderedPlayTriggers(G: GameState, ordered: PendingAbility[]): void {
  const suspended = G.suspendedTriggerBuffer;
  if (!suspended) return;
  G.pendingAbilities.unshift(...ordered);
  G.triggerBuffer = suspended.triggers;
  G.triggerBufferPlayerId = suspended.playerId;
  G.suspendedTriggerBuffer = undefined;
}

function simultaneousGroupId(trigger: PendingAbility): string | undefined {
  return trigger.simultaneousResolutionId ?? trigger.context?.movementBatchId;
}

/** Mark eligible queued triggers at the completion of the ability that produced them. */
export function markCompletionTriggerGroups(
  queue: PendingAbility[],
  completed: PendingAbility,
  nestedCount: number,
  turnPlayerId = completed.context?.turnPlayerId ?? completed.playerId,
): void {
  if (nestedCount === 0) return;
  const children = queue.slice(0, nestedCount);
  if (extendSimultaneousGroupWithPlays(queue, completed, children)) return;
  markNewMovementGroups(queue, children, turnPlayerId);
}

function extendSimultaneousGroupWithPlays(
  queue: PendingAbility[],
  completed: PendingAbility,
  children: PendingAbility[],
): boolean {
  const batch = simultaneousGroupId(completed);
  if (
    !batch ||
    !children.every(
      (child) => child.playerId === completed.playerId && child.ability.timing === 'onPlayed',
    )
  )
    return false;

  let end = children.length;
  while (queue[end]?.playerId === completed.playerId && simultaneousGroupId(queue[end]) === batch)
    end++;
  if (end === children.length) return false;

  const group = queue.slice(0, end);
  for (const trigger of group) {
    trigger.simultaneousResolutionId = batch;
    delete trigger.playTriggerOrderSize;
  }
  markSimultaneousGroup(group);
  return true;
}

function markNewMovementGroups(
  queue: PendingAbility[],
  children: PendingAbility[],
  turnPlayerId: string,
): void {
  for (let index = 0; index < children.length; ) {
    const first = children[index];
    const movement = first.context?.movementBatchId;
    let end = index + (first.playTriggerOrderSize ?? 1);
    if (movement && !first.playTriggerOrderSize) {
      end = nextAfterMovementGroup(children, end, movement);
      const group = children.slice(index, end);
      const active = group.filter((trigger) => trigger.playerId === turnPlayerId);
      const inactive = group.filter((trigger) => trigger.playerId !== turnPlayerId);
      markSimultaneousGroup(active);
      markSimultaneousGroup(inactive);
      queue.splice(index, group.length, ...active, ...inactive);
    }
    index = end;
  }
}

function nextAfterMovementGroup(children: PendingAbility[], start: number, batch: string): number {
  for (let index = start; index < children.length; index++) {
    const trigger = children[index];
    if (trigger.context?.movementBatchId !== batch || trigger.playTriggerOrderSize) return index;
  }
  return children.length;
}

function markSimultaneousGroup(group: PendingAbility[]): void {
  if (new Set(group.map((trigger) => trigger.sourceCardId)).size > 1)
    group[0].playTriggerOrderSize = group.length;
}
