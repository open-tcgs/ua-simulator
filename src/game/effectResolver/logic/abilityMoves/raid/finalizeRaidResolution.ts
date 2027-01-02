import { getAllAbilities } from '../../../../selectors/cardRuntime';
import type { CardInstance, GameState } from '@core-types';
import { getRecordedPlay } from '../../../mutators/playedCardHistory';
import type { RaidTriggerState } from '../../../queries/getRaidTriggerBase';
import { resolvePendingAbilityQueue } from '../../pendingAbility/resolvePendingAbilityQueue';
import { commitTriggers } from '../../commitTriggers';
import { checkAbilityPreamble } from '../../checkAbilityPreamble';
import { collectTriggerCandidates } from '../../triggerAbility/collectTriggerCandidates';
import { shouldTriggerAbility } from '../../../queries/shouldTriggerAbility';
import { getReplayableOnPlayed } from '../../../queries/replayableOnPlayed';
import type { TriggerContext } from '../../../types';

/** Preserve the field source hidden by placement for this on-play event only. */
export function prepareRaidPlayedDispatch(
  G: GameState,
  context: TriggerContext,
  raidTriggers?: RaidTriggerState,
): { context: TriggerContext; extraCards: CardInstance[] } {
  if (!raidTriggers?.observerAbilityIds.length || !context.completedRaidCardId)
    return { context, extraCards: [] };
  const { previousTarget, observerAbilityIds } = raidTriggers;
  const play = getRecordedPlay(G, context.completedRaidCardId, context.playedCardOccurrence);
  const zone = play?.zone;
  if (zone !== 'frontLine' && zone !== 'energyLine') return { context, extraCards: [] };

  return {
    context: {
      ...context,
      raidObserverOrigin: {
        cardId: previousTarget.gameCardId,
        zone,
        abilityIds: observerAbilityIds,
      },
    },
    extraCards: [previousTarget],
  };
}

export function shouldBatchRaidTriggers(
  G: GameState,
  context: TriggerContext,
  hasRaidedOnAbility: boolean,
  extraCards: CardInstance[] = [],
): boolean {
  if (hasRaidedOnAbility) return true;
  // Preserve the normal Raid sequence unless another card can observe the play.
  return collectTriggerCandidates(G, 'onPlayed', context, extraCards).some(
    ({ card, pId, capturedRaidObserver }) => {
      if (card.gameCardId === context.completedRaidCardId) return false;
      const abilities = getAllAbilities(card, capturedRaidObserver ? undefined : G);
      return (capturedRaidObserver ? abilities.flatMap(getReplayableOnPlayed) : abilities).some(
        (ability) =>
          ability.timing === 'onPlayed' &&
          shouldTriggerAbility(
            card,
            ability,
            context,
            G,
            capturedRaidObserver ? 'snapshot' : 'all',
          ) &&
          checkAbilityPreamble(G, ability, card.gameCardId, pId, true, context, undefined, {
            isTriggerCollection: true,
          }) === true,
      );
    },
  );
}

function resolveInitialPending(G: GameState, playerId: string) {
  if (G.pendingAbilities.length === 0) return undefined;
  const queueResult = resolvePendingAbilityQueue(G, playerId);
  if (
    typeof queueResult === 'object' &&
    'status' in queueResult &&
    queueResult.status === 'WAITING_FOR_INPUT'
  ) {
    return queueResult;
  }
  return undefined;
}

function checkTriggerOrdering(
  G: GameState,
  playerId: string,
  ctResult?: ReturnType<typeof commitTriggers>,
) {
  if (G.triggerBuffer.length === 0) return undefined;
  const result = ctResult ?? commitTriggers(G, playerId);
  if (result.needsOrdering) {
    G.stage = 'orderTriggers';
    return {
      status: 'WAITING_FOR_INPUT' as const,
      stage: 'orderTriggers' as const,
      playerId: result.orderingPlayerId || playerId,
    };
  }
  return undefined;
}

export function drainRaidResolution(G: GameState, playerId: string) {
  const ctResult = G.triggerBuffer.length > 0 ? commitTriggers(G, playerId) : undefined;

  const initial = resolveInitialPending(G, playerId);
  if (initial) return initial;

  const ordering = checkTriggerOrdering(G, playerId, ctResult);
  if (ordering) return ordering;

  return resolvePendingAbilityQueue(G, playerId);
}

/**
 * Marks the current raid action as resolved and processes the next pending ability.
 */
export function finalizeRaidResolution(G: GameState, playerId: string, skipIncrement = false) {
  if (G.activeResolution && !skipIncrement) {
    G.activeResolution.actionIndex = (G.activeResolution.actionIndex || 0) + 1;
    G.activeResolution.targets = [];
  }

  return drainRaidResolution(G, playerId);
}
