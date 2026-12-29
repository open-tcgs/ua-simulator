import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, GameState, PlayCostReductionScope } from '@core-types';
import { getEffectiveRequiredEnergy } from './getEffectiveRequiredEnergy';
import { evaluateCardPassives } from './evaluatePassiveEffects';
import { findCardContainer } from './findCardContainer';
import {
  getMatchingPlayCostReductions,
  type PlayCostReductionEffect,
} from './matchesPlayCostReduction';
import { resolvePendingPlaySourceZone } from './resolvePendingPlaySourceZone';
import { getTurnPlayerId } from './getTurnPlayerId';
import { combineAttribute, evaluateAttributeRead } from '../../attributes/evaluation';

export interface PlayCostResult {
  apCost: number;
  energyCost: number;
}

export interface PlayCostQuote {
  cardId: string;
  printedRequiredEnergy: number;
  cost: PlayCostResult;
  effects: readonly PlayCostReductionEffect[];
}

function sumFieldReductions(effects: readonly PlayCostReductionEffect[]) {
  let ap = 0;
  let energy = 0;
  for (const effect of effects) {
    ap += effect.reduction.ap ?? 0;
    energy += effect.reduction.energy ?? 0;
  }
  return { ap, energy };
}

export const getEffectivePlayCost = (
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone?: string,
  scope: PlayCostReductionScope = 'play',
  raidBaseCardId?: string,
): PlayCostResult => {
  return quotePlayCost(G, card, playerId, sourceZone, scope, raidBaseCardId).cost;
};

export function quotePlayCost(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone?: string,
  scope: PlayCostReductionScope = 'play',
  raidBaseCardId?: string,
): PlayCostQuote {
  return evaluateAttributeRead(
    G,
    {
      attribute: 'apCost',
      cardId: card.gameCardId,
      scope: JSON.stringify([playerId, sourceZone, scope, raidBaseCardId]),
    },
    () => evaluatePlayCost(G, card, playerId, sourceZone, scope, raidBaseCardId),
  );
}

function evaluatePlayCost(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone: string | undefined,
  scope: PlayCostReductionScope,
  raidBaseCardId?: string,
): PlayCostQuote {
  const activeTurnPlayerId = getTurnPlayerId(G) ?? playerId;
  const baseEnergy = getEffectiveRequiredEnergy(
    G,
    card,
    playerId,
    activeTurnPlayerId,
    scope,
    raidBaseCardId,
  );
  const selfPassives = evaluateCardPassives(
    G,
    card,
    playerId,
    activeTurnPlayerId,
    ['reducePlayCost'],
    'play',
    scope,
  );

  const currentZone = sourceZone ?? findCardContainer(G, card.gameCardId)?.zone;
  const resolvedSourceZone = resolvePendingPlaySourceZone(G, card.gameCardId, currentZone);
  const effects = getMatchingPlayCostReductions(G, card, playerId, resolvedSourceZone, scope);
  const field = sumFieldReductions(effects);
  const self = selfPassives.playCostReduction;

  return {
    cardId: card.gameCardId,
    printedRequiredEnergy: resolveCardDefinition(card).requiredEnergy,
    cost: {
      apCost: combineAttribute('apCost', resolveCardDefinition(card).apCost, [-self.ap, -field.ap]),
      energyCost: combineAttribute('requiredEnergy', baseEnergy, [-self.energy, -field.energy]),
    },
    effects,
  };
}
