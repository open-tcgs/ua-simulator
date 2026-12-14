import type { GameState, PendingAbility } from '@core-types';
import { logger } from '@engine/utils';
import { INVALID_MOVE } from 'boardgame.io/core';
import { queueAbilityInstance } from '../effectResolver';
import { hasEquivalentOptionalTriggerCopies } from '../effectResolver/queries/hasEquivalentOptionalTriggerCopies';
import { chooseNextCombatLifeTrigger } from '../effectResolver/logic/combat/lifeTriggerWindow';
import { commitImpactTriggerOrder } from '../effectResolver/logic/combat/impactTriggerOrder';
import { commitOrderedPlayTriggers } from '../effectResolver/logic/playTriggerOrdering';

type ChooseTriggerOrderArgs = { order: number[] } | { batchId: string; groupId: string };

function choosePlayTriggerOrder(G: GameState, playerId: string, args: ChooseTriggerOrderArgs) {
  if ('batchId' in args || G.triggerBufferPlayerId !== playerId) return INVALID_MOVE;
  const { order } = args;
  const ordered = order.map((index) => G.triggerBuffer[index]);
  if (
    ordered.length !== G.triggerBuffer.length ||
    ordered.some((trigger, index) => !trigger || !Number.isInteger(order[index])) ||
    new Set(order).size !== order.length
  ) {
    return INVALID_MOVE;
  }
  commitOrderedPlayTriggers(G, ordered);
  return {};
}

function chooseLifeTriggerOrder(
  G: GameState,
  playerId: string,
  args: Extract<ChooseTriggerOrderArgs, { batchId: string }>,
) {
  if (G.triggerBufferPlayerId !== playerId) {
    logger.error("chooseTriggerOrder: not this player's turn to choose a life trigger");
    return INVALID_MOVE;
  }
  return chooseNextCombatLifeTrigger(G, playerId, args);
}

function commitPlayerTriggerOrder(
  G: GameState,
  playerId: string,
  playerTriggers: PendingAbility[],
  order: number[],
) {
  // Sort player triggers based on the provided order (indices into playerTriggers array)
  const orderedTriggers = order.map((index) => playerTriggers[index]);

  if (playerTriggers.some((trigger) => trigger.isImpactOrderEntry)) {
    if (
      orderedTriggers.some((trigger, index) => !trigger || !Number.isInteger(order[index])) ||
      new Set(order).size !== order.length
    )
      return INVALID_MOVE;
    if (commitImpactTriggerOrder(G, playerId, orderedTriggers)) return {};
  }

  // Add to pendingAbilities
  orderedTriggers.forEach((t) => queueAbilityInstance(G, t));

  // Remove from buffer
  G.triggerBuffer = G.triggerBuffer.filter((t) => t.playerId !== playerId);
  G.triggerBufferPlayerId = null;

  return {};
}

export const orchestration = {
  chooseTriggerOrder: (G: GameState, playerId: string, args: ChooseTriggerOrderArgs) => {
    if (G.suspendedTriggerBuffer) return choosePlayTriggerOrder(G, playerId, args);
    if ('batchId' in args) return chooseLifeTriggerOrder(G, playerId, args);

    const { order } = args;
    if (G.triggerBufferPlayerId !== playerId) {
      logger.error("chooseTriggerOrder: not this player's turn to order triggers");
      return INVALID_MOVE;
    }

    const playerTriggers = G.triggerBuffer.filter((t) => t.playerId === playerId);
    if (order.length <= 1 && hasEquivalentOptionalTriggerCopies(G, playerId)) {
      // For interchangeable optional sources, a short order means use this source or decline all.
      if (order.length === 1) {
        const [index] = order;
        if (!Number.isInteger(index)) return INVALID_MOVE;
        const selected = playerTriggers[index];
        if (!selected) return INVALID_MOVE;
        queueAbilityInstance(G, {
          ...selected,
          context: { ...selected.context, playerId, preconfirmedOptional: true },
        });
      }
      G.triggerBuffer = [];
      G.triggerBufferPlayerId = null;
      return {};
    }

    if (order.length !== playerTriggers.length) {
      logger.error('chooseTriggerOrder: order length does not match trigger count');
      return INVALID_MOVE;
    }

    return commitPlayerTriggerOrder(G, playerId, playerTriggers, order);
  },
};
