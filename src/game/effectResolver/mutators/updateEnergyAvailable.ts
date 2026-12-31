import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { Field, GameState } from '@core-types';
import type { CardColor } from '../../../types/card/properties';
import { getEffectiveEnergyGeneration } from '../queries/getEffectiveEnergyGeneration';
import { evaluateCardPassives } from '../queries/evaluatePassiveEffects';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { getTurnPlayerId } from '../queries/getTurnPlayerId';
import { getCardEnergyAuras, getFieldEnergyAuras } from '../queries/fieldEnergyAuras';
import { fieldEffectCards } from '../queries/liveEffectProviders';

export function calculateEnergyGenerationMultiplier(G: GameState, playerId: string): number {
  return (G.fieldEffects ?? []).reduce(
    (acc, effect) =>
      effect.type === 'energyGenerationMultiplier' && effect.playerId === playerId
        ? acc * (effect.multiplier ?? 1)
        : acc,
    1,
  );
}

export function calculateAvailableEnergy(
  G: GameState,
  field: Field,
  playerId: string,
  color?: CardColor,
): number {
  const auras = getFieldEnergyAuras(G, playerId);
  let energyFromEnergyLine = 0;
  for (const card of fieldEffectCards(field, ['energyLine'])) {
    const { energyBonus } = getCardEnergyAuras(G, card, playerId, auras, color);
    energyFromEnergyLine += getEffectiveEnergyGeneration(G, card, playerId, {
      color,
      fieldEnergyBonus: energyBonus,
    });
  }
  const baseEnergy =
    energyFromEnergyLine + calculateFrontLineEnergy(G, field, playerId, auras, color);
  return baseEnergy * calculateEnergyGenerationMultiplier(G, playerId);
}

function calculateFrontLineEnergy(
  G: GameState,
  field: Field,
  playerId: string,
  auras: ReturnType<typeof getFieldEnergyAuras>,
  color?: CardColor,
) {
  const turnPlayerId = G.turnPlayerId ?? getTurnPlayerId(G);
  const frontLineGrants = (G.fieldEffects ?? []).filter(
    (effect) => effect.type === 'frontLineEnergy',
  );
  let energyFromFrontLine = 0;
  for (const card of fieldEffectCards(field, ['frontLine'])) {
    const { energyBonus, generatesFromFrontLine } = getCardEnergyAuras(
      G,
      card,
      playerId,
      auras,
      color,
    );
    if (color !== undefined && resolveCardDefinition(card).color !== color && !energyBonus) continue;
    const passives = evaluateCardPassives(G, card, playerId, turnPlayerId, [
      'generateEnergyFromFrontLine',
    ]);
    if (
      generatesFromFrontLine ||
      passives.generateEnergyFromFrontLine ||
      frontLineGrants.some((effect) => {
        const restrictions = effect.targetRestrictions;
        if (effect.playerId !== playerId && !restrictions.targetField && !restrictions.cardId) {
          return false;
        }
        return matchesRestrictions(card, restrictions, {
          G,
          playerId: effect.playerId,
          cardOwnerId: playerId,
          turnPlayerId,
          sourceCardId: effect.sourceCardId,
          skipProtectionCheck: true,
        });
      })
    ) {
      energyFromFrontLine += getEffectiveEnergyGeneration(G, card, playerId, {
        color,
        fieldEnergyBonus: energyBonus,
      });
    }
  }

  return energyFromFrontLine;
}

export const updateEnergyAvailable = (G: GameState, field: Field, playerId: string) => {
  const total = calculateAvailableEnergy(G, field, playerId);
  try {
    field.energyAvailable = total;
  } catch {
    // Ignored if field is frozen (e.g. during test queries)
  }
};
