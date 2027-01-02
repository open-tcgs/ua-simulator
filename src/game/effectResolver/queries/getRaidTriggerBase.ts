import type { CardInstance, GameState } from '@core-types';
import { projectResolvedCardSuppression } from '../../attributes/projectLegacyResolvedAttributes';
import { getAllAbilities, getGrantedAbilities } from '../../selectors/cardRuntime';
import { isAbilitySuppressed } from './isAbilitySuppressed';
import { getReplayableOnPlayed } from './replayableOnPlayed';

export interface RaidTriggerState {
  previousTarget: CardInstance;
  observerAbilityIds: string[];
}

/** Stepped Raid places the new character onto the original Raid base. */
export function getRaidTriggerBase(target?: CardInstance): CardInstance | undefined {
  if (!target?.isRaided) return target;
  return target.cardsUnder?.find((card) => card.gameCardId === target.raidedCard) ?? target;
}

/** Capture the original base's trigger state before Raid clears its received effects. */
export function captureRaidDispatchState(G: GameState, target: CardInstance): RaidTriggerState {
  const previousTarget = captureRaidTriggerState(G, target);
  const observerAbilityIds = target.isRaided ? [] : getEligibleObserverIds(G, target);
  return { previousTarget, observerAbilityIds };
}

function getEligibleObserverIds(G: GameState, target: CardInstance): string[] {
  // Raid placement clears per-card usage and moves the target outside line-based suppression.
  const usedAbilities = G.turnHistory.usedAbilities;
  return getAllAbilities(target, G)
    .filter(
      (ability) =>
        ability.timing === 'onPlayed' &&
        !isAbilitySuppressed(target, ability, G) &&
        !(ability.oncePerTurn && usedAbilities.includes(ability.id)),
    )
    .flatMap(getReplayableOnPlayed)
    .filter((ability) => !ability.oncePerTurn || !usedAbilities.includes(ability.id))
    .map(({ id }) => id);
}

export function captureRaidTriggerState(G: GameState, target: CardInstance): CardInstance {
  const base = getRaidTriggerBase(target) ?? target;
  const grants = getGrantedAbilities(base, G);
  const snapshot = projectResolvedCardSuppression(
    G,
    { ...base, ...(grants.length ? { tempAbilities: [...grants] } : {}) },
    null,
  );
  if (base === target) return snapshot;
  return {
    ...target,
    cardsUnder: target.cardsUnder?.map((card) => (card === base ? snapshot : card)) ?? [],
  };
}
