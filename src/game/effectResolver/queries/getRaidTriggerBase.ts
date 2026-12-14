import type { CardInstance, GameState } from '@core-types';
import { projectResolvedCardSuppression } from '../../attributes/projectLegacyResolvedAttributes';
import { getGrantedAbilities } from '../../selectors/cardRuntime';

/** Stepped Raid places the new character onto the original Raid base. */
export function getRaidTriggerBase(target?: CardInstance): CardInstance | undefined {
  if (!target?.isRaided) return target;
  return target.cardsUnder?.find((card) => card.gameCardId === target.raidedCard) ?? target;
}

/** Capture the original base's trigger state before Raid clears its received effects. */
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
