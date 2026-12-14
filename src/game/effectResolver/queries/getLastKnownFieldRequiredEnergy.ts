import { CardInstanceId, GameState } from '@core-types';

/**
 * Returns the effective required energy of a card immediately prior to its most
 * recent field-line departure recorded in turn history.
 *
 * This provides durable Last Known Information (LKI) semantics for abilities that
 * check the energy of a departed card (e.g. Bazz-B 008 checking a sidelined ally's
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
