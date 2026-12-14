import { GameState, LifeTriggerGroup, PendingAbility } from '@core-types';
import { INVALID_MOVE } from 'boardgame.io/core';
import { queueAbilityInstance } from '../../mutators/queueAbilityInstance';
import { getPlayerField } from '../../queries/getPlayerField';
import { revalidateQueuedLifeTrigger } from '../triggerAbility/handleAbilityActivation';

type LifeWindowAdvance =
  | { kind: 'none' }
  | { kind: 'queued' }
  | { kind: 'waiting'; playerId: string };

function getActiveWindow(G: GameState) {
  return G.lifeTriggerWindows?.at(-1);
}

function isLifeTriggerPending(
  pending: PendingAbility,
  damagedPlayerId: string,
  sourceCardIds: ReadonlySet<string>,
): boolean {
  return (
    pending.playerId === damagedPlayerId &&
    pending.ability.timing === 'onTrigger' &&
    sourceCardIds.has(pending.sourceCardId)
  );
}

function groupBySourceCard(
  batchId: string,
  pendingAbilities: PendingAbility[],
): LifeTriggerGroup[] {
  const groups = new Map<string, LifeTriggerGroup>();

  for (const pending of pendingAbilities) {
    const existing = groups.get(pending.sourceCardId);
    const preparedPending: PendingAbility = {
      ...pending,
      lifeTriggerWindow: {
        batchId,
        snapshotPreamble: true,
        deferPreValidation: true,
      },
    };

    if (existing) {
      existing.abilities.push(preparedPending);
      continue;
    }

    groups.set(pending.sourceCardId, {
      id: `${batchId}:${pending.sourceCardId}`,
      sourceCardId: pending.sourceCardId,
      playerId: pending.playerId,
      abilities: [preparedPending],
    });
  }

  return [...groups.values()];
}

/**
 * Moves only the damaged cards' already-snapshotted onTrigger abilities out of
 * the generic trigger buffer. Observer/onSidelined abilities deliberately stay
 * in that buffer so normal AP/NAP priority remains unchanged.
 */
export function captureCombatLifeTriggerWindow(
  G: GameState,
  damagedPlayerId: string,
  sourceCardIds: readonly string[],
): void {
  if (sourceCardIds.length === 0) return;

  const sourceIdSet = new Set(sourceCardIds);
  const matching = G.triggerBuffer.filter((pending) =>
    isLifeTriggerPending(pending, damagedPlayerId, sourceIdSet),
  );
  if (matching.length === 0) return;

  G.lifeTriggerWindowSequence = (G.lifeTriggerWindowSequence ?? 0) + 1;
  const batchId = `life-trigger-${G.lifeTriggerWindowSequence}`;
  G.triggerBuffer = G.triggerBuffer.filter(
    (pending) => !isLifeTriggerPending(pending, damagedPlayerId, sourceIdSet),
  );

  G.lifeTriggerWindows ??= [];
  G.lifeTriggerWindows.push({
    id: batchId,
    damagedPlayerId,
    unresolvedGroups: groupBySourceCard(batchId, matching),
  });
}

export function hasCombatLifeTriggerWork(G: GameState): boolean {
  return (G.lifeTriggerWindows?.length ?? 0) > 0;
}

function queueGroup(G: GameState, group: LifeTriggerGroup): void {
  const reverseAbilities = [...group.abilities].reverse();
  const defaultDestination = reverseAbilities.find(
    (pending) => pending.defaultDestinationZone !== undefined,
  )?.defaultDestinationZone;
  const defaultDestinationCause = reverseAbilities.find(
    (pending) => pending.defaultDestinationCause !== undefined,
  )?.defaultDestinationCause;

  group.abilities.forEach((pending, index) => {
    const isLastAbility = index === group.abilities.length - 1;
    queueAbilityInstance(
      G,
      revalidateQueuedLifeTrigger(G, {
        ...pending,
        // Keep the life card in Resolution for all abilities printed on it. The
        // final ability retains the normal cleanup destination and owns the move.
        defaultDestinationZone: isLastAbility ? defaultDestination : undefined,
        defaultDestinationCause: isLastAbility ? defaultDestinationCause : undefined,
      }),
    );
  });
}

function commitGroup(
  G: GameState,
  windowId: string,
  groupId: string,
  playerId: string,
): object | typeof INVALID_MOVE {
  const window = getActiveWindow(G);
  if (!window || window.id !== windowId) return INVALID_MOVE;
  // The regular simultaneous-trigger buffer is authoritative ahead of a life
  // window. A client must not be able to bypass same-owner observers by
  // submitting a life-window id while that buffer is still being ordered.
  if (G.triggerBuffer.length > 0) return INVALID_MOVE;
  if (window.damagedPlayerId !== playerId || window.currentGroupId) return INVALID_MOVE;
  if (window.unresolvedGroups.length < 2) return INVALID_MOVE;

  const groupIndex = window.unresolvedGroups.findIndex((group) => group.id === groupId);
  if (groupIndex < 0) return INVALID_MOVE;

  const [group] = window.unresolvedGroups.splice(groupIndex, 1);
  window.currentGroupId = group.id;
  G.triggerBufferPlayerId = null;
  queueGroup(G, group);
  return {};
}

/**
 * Submits the one-and-only next source-card group. This intentionally does not
 * accept a client index or a full future ordering.
 */
export function chooseNextCombatLifeTrigger(
  G: GameState,
  playerId: string,
  args: { batchId: string; groupId: string },
): object | typeof INVALID_MOVE {
  return commitGroup(G, args.batchId, args.groupId, playerId);
}

/**
 * Advances only after the normal queue is empty. `resolveCombatTriggers`
 * drains the selected group and every nested ability before calling this again.
 */
export function advanceCombatLifeTriggerWindow(G: GameState): LifeWindowAdvance {
  const window = getActiveWindow(G);
  if (!window) return { kind: 'none' };

  if (window.currentGroupId) {
    window.currentGroupId = undefined;
  }

  const hasMultipleChoices = window.unresolvedGroups.length >= 2;
  const onlyIneligibleFinals =
    hasMultipleChoices &&
    getPlayerField(G, window.damagedPlayerId).life.length > 0 &&
    window.unresolvedGroups.every((group) =>
      group.abilities.every((pending) => pending.ability.triggerType === 'final'),
    );
  if (hasMultipleChoices && !onlyIneligibleFinals) {
    G.triggerBufferPlayerId = window.damagedPlayerId;
    G.stage = 'orderTriggers';
    return { kind: 'waiting', playerId: window.damagedPlayerId };
  }

  // Drain an ineligible Final through the ordinary preamble and cleanup. Recheck
  // the next group after cleanup and any resulting triggers have resolved.
  if (window.unresolvedGroups.length > 0) {
    const [group] = window.unresolvedGroups.splice(0, 1);
    window.currentGroupId = group.id;
    G.triggerBufferPlayerId = null;
    queueGroup(G, group);
    return { kind: 'queued' };
  }

  G.lifeTriggerWindows?.pop();
  G.triggerBufferPlayerId = null;
  return { kind: 'none' };
}
