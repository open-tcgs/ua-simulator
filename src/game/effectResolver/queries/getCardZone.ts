import { GameState } from '@core-types';
import { getPlayerField } from './getPlayerField';

export function getCardZone(
  G: GameState,
  cardId: string,
  playerId: string,
): 'frontLine' | 'energyLine' | null {
  const field = getPlayerField(G, playerId);

  if (field.frontLine.some((c) => c?.gameCardId === cardId)) {
    return 'frontLine';
  }

  if (field.energyLine.some((c) => c?.gameCardId === cardId)) {
    return 'energyLine';
  }

  return null;
}
