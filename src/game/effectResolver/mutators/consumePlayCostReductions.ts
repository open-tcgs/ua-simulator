import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { GameState, PlayCostReductionScope } from '@core-types';
import type { PlayCostQuote } from '../queries/getEffectivePlayCost';
import type { CardInstance } from '../../atoms/runtimeCard';
import {
  getMatchingPlayCostReductions,
  type PlayCostReductionEffect,
} from '../queries/matchesPlayCostReduction';

export function consumeQuotedPlayCostReductions(
  G: GameState,
  { printedRequiredEnergy, effects }: Omit<PlayCostQuote, 'cost'>,
): void {
  const applicable = new Set(effects);
  G.fieldEffects = G.fieldEffects.filter((effect) => {
    if (effect.type !== 'playCostReduction' || !applicable.has(effect)) return true;
    if (effect.useLimitPer === 'requiredEnergy') {
      const used = effect.usedRequiredEnergy ?? [];
      // Projected plays share the parent effect's nested arrays.
      if (!used.includes(printedRequiredEnergy))
        effect.usedRequiredEnergy = [...used, printedRequiredEnergy];
      return true;
    }
    if (effect.useLimit === undefined) return false;
    effect.useLimit--;
    return effect.useLimit > 0;
  });
}

function isPairedActiveReduction(effect: PlayCostReductionEffect) {
  return (
    effect.playStateOverride === 'active' && effect.untilNextPlayOf && effect.duration === 'turn'
  );
}

/**
 * Consume the matching reductions for a committed play without a stored quote.
 */
export const consumePlayCostReductions = (
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone: string,
  scope: PlayCostReductionScope = 'play',
): void => {
  const effects = getMatchingPlayCostReductions(G, card, playerId, sourceZone, scope);
  consumeQuotedPlayCostReductions(G, {
    cardId: card.gameCardId,
    printedRequiredEnergy: resolveCardDefinition(card).requiredEnergy,
    // Only a post-play lookup can pick up a new discount created by this play.
    effects: effects.filter(
      (effect) => effect.sourceCardId !== card.gameCardId || isPairedActiveReduction(effect),
    ),
  });
};
