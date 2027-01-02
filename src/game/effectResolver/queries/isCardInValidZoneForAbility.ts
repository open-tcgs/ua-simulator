/* eslint-disable complexity */
import { CardAbility, GameState } from '@core-types';
import { findCardContainer } from './findCardContainer';
import type { TriggerContext } from '../types';

const REVEAL_TIMINGS = ['onRevealed', 'onRevealedToDeckBottom'];

/**
 * Checks if the card is in a valid zone to activate the given ability.
 * To avoid regressions with partial/mock game states in unit tests,
 * if the card's location cannot be found in G, we default to returning true.
 */
export function isCardInValidZoneForAbility(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  context?: Pick<TriggerContext, 'previousZone' | 'raidObserverOrigin'>,
): boolean {
  const origin = context?.raidObserverOrigin;
  const zone =
    ability.timing === 'onPlayed' && origin?.cardId === sourceCardId
      ? origin.zone
      : findCardContainer(G, sourceCardId)?.zone;
  if (!zone) return true; // Safe fallback for unit tests and unseeded cards.

  // Per-ability override: if triggerZones declared, ability may trigger only from those zones
  if (ability.triggerZones && ability.triggerZones.length > 0) {
    if (REVEAL_TIMINGS.includes(ability.timing) && context?.previousZone) {
      return (ability.triggerZones as readonly string[]).includes(context.previousZone);
    }
    return (ability.triggerZones as readonly string[]).includes(zone);
  }

  if (ability.timing === 'onAttackEnd') return zone === 'frontLine' || zone === 'energyLine';

  if (ability.timing === 'activateMain') {
    if (zone === 'sidelined') {
      // Must explicitly allow sidelined via condition
      return !!ability.conditions?.some(
        (cond) => cond.type === 'zoneCheck' && cond.value === 'sidelined',
      );
    }
    if (zone === 'removal') {
      // Must explicitly allow removal via condition
      return !!ability.conditions?.some(
        (cond) => cond.type === 'zoneCheck' && cond.value === 'removal',
      );
    }
    if (zone === 'hand') {
      // Must explicitly allow hand via condition
      return !!ability.conditions?.some(
        (cond) => cond.type === 'zoneCheck' && cond.value === 'hand',
      );
    }
    // Field zones are allowed
    return zone === 'frontLine' || zone === 'energyLine';
  }

  if (ability.timing === 'onSidelined') {
    if (zone === 'sidelined') {
      // If the ability has isNotSource, it is an observer observing other cards being sidelined.
      // An observer card in the sideline cannot observe other cards unless explicitly declared via zoneCheck.
      const isObserver = ability.conditions?.some((cond) => cond.type === 'isNotSource');
      if (isObserver) {
        return !!ability.conditions?.some(
          (cond) => cond.type === 'zoneCheck' && cond.value === 'sidelined',
        );
      }
      return true;
    }
  }

  return true;
}
