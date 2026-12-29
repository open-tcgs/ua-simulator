import { resolveCardDefinition, getStoredEnergyGeneration } from '../../selectors/cardDefinitionResolver';
import { CardInstance, GameState } from '@core-types';
import type { CardColor } from '../../../types/card/properties';
import { findCardContainer } from './findCardContainer';
import { getCardEnergyAuras, getFieldEnergyAuras } from './fieldEnergyAuras';
import { evaluateCardPassives } from './evaluatePassiveEffects';
import { getTurnPlayerId } from './getTurnPlayerId';
import { combineAttribute, evaluateAttributeRead } from '../../attributes/evaluation';
import { collectResolvedEnergyModifiers } from '../../attributes/resolvedFieldAttributes';

export const getEffectiveEnergyGeneration = (
  G: GameState,
  card: CardInstance,
  playerId: string,
  options?: { color?: CardColor; fieldEnergyBonus: number },
) => {
  const turnPlayerId = G.turnPlayerId ?? getTurnPlayerId(G);
  return evaluateAttributeRead(
    G,
    {
      attribute: 'energyGeneration',
      cardId: card.gameCardId,
      scope: JSON.stringify([playerId, turnPlayerId, options?.color]),
    },
    () => {
      const bonus = options?.fieldEnergyBonus ?? getLiveFieldEnergyBonus(G, card, playerId);
      if (options?.color && options.color !== resolveCardDefinition(card).color) return bonus;
      return evaluateGeneration(G, card, playerId, turnPlayerId) + bonus;
    },
  );
};

function getLiveFieldEnergyBonus(G: GameState, card: CardInstance, playerId: string): number {
  const auras = getFieldEnergyAuras(G, playerId);
  if (!auras.length) return 0;
  const location = findCardContainer(G, card.gameCardId);
  if (location?.playerId !== playerId || !['frontLine', 'energyLine'].includes(location.zone))
    return 0;
  return getCardEnergyAuras(G, card, playerId, auras).energyBonus;
}

function evaluateGeneration(
  G: GameState,
  card: CardInstance,
  playerId: string,
  turnPlayerId: string | undefined,
): number {
  const passives = evaluateCardPassives(G, card, playerId, turnPlayerId, ['gainEnergyGeneration']);
  const { field, turn, permanent } = collectResolvedEnergyModifiers(
    G,
    card,
    'modifyEnergyGeneration',
  );

  // A legacy permanent gain may already be part of the stored value.
  return combineAttribute('energyGeneration', getStoredEnergyGeneration(card) + permanent, [
    (card.tempEnergyGeneration ?? 0) + turn,
    passives.energyGeneration,
    field,
  ]);
}
