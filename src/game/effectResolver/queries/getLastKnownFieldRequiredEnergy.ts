import { CardInstanceId, GameState } from '@core-types';
import { findCardContainer } from './findCardContainer';

/** An earlier departure no longer describes a card that has returned to either line. */
export function getDepartedCardRequiredEnergy(
  G: GameState,
  cardId: CardInstanceId,
): number | undefined {
  const zone = findCardContainer(G, cardId)?.zone;
  if (zone === 'frontLine' || zone === 'energyLine') return undefined;
  return getLastKnownFieldRequiredEnergy(G, cardId);
}

/**
 * Returns the effective required energy of a card immediately prior to its most
 * recent field-line departure recorded in turn history.
 *
 * This provides durable Last Known Information (LKI) semantics for abilities that
 * check the energy of a departed card (for example, checking a sidelined ally's
 * energy across intervening moves or batch operations).
 */
export function getLastKnownFieldRequiredEnergy(
  G: GameState,
  cardId: CardInstanceId,
): number | undefined {
  for (let index = G.turnHistory.events.length - 1; index >= 0; index--) {
    const event = G.turnHistory.events[index];
    if (
      event.type === 'movedToZone' &&
      event.cardId === cardId &&
      event.currentRequiredEnergyBeforeMove !== undefined
    ) {
      return event.currentRequiredEnergyBeforeMove;
    }
  }
  return undefined;
}
