import type { CardInstance, Field, GameState } from '@core-types';
import { calculateAvailableEnergy } from '../mutators/updateEnergyAvailable';
import { getEffectiveCardColors } from './getEffectiveCardColors';

export function hasMatchingRequiredEnergy(
  G: GameState,
  field: Field,
  playerId: string,
  card: CardInstance,
  requiredEnergy: number,
): boolean {
  if (requiredEnergy <= 0) return true;
  if (
    card.allowMixedEnergyFromHand &&
    field.hand.some((handCard) => handCard.gameCardId === card.gameCardId)
  ) {
    return calculateAvailableEnergy(G, field, playerId) >= requiredEnergy;
  }
  const colors =
    card.intrinsicColorIdentity?.requiredEnergyColors === 'all'
      ? getEffectiveCardColors(card)
      : [card.color];
  return colors.some(
    (color) => calculateAvailableEnergy(G, field, playerId, color) >= requiredEnergy,
  );
}
