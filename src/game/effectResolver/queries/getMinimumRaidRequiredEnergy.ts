import type { CardInstance, GameState } from '@core-types';
import { getPlayerField } from './getPlayerField';
import { hasRaidTargets } from './hasRaidTargets';
import { getEffectiveRequiredEnergy } from './getEffectiveRequiredEnergy';

/** Preview alternatives independently; never combine discounts from different bases. */
export function getMinimumRaidRequiredEnergy(
  G: GameState,
  card: CardInstance,
  playerId: string,
  turnPlayerId?: string,
): number {
  const baseCost = getEffectiveRequiredEnergy(G, card, playerId, turnPlayerId, 'raid');
  return hasRaidTargets(getPlayerField(G, playerId), card, { G, playerId }).reduce(
    (minimum, base) =>
      Math.min(
        minimum,
        getEffectiveRequiredEnergy(G, card, playerId, turnPlayerId, 'raid', base.gameCardId),
      ),
    baseCost,
  );
}
