import { CardInstance, GameState } from '@core-types';
import { getEffectiveMergedKeywordValue } from './cardKeywords';

export function getImpactValue(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return (
    getEffectiveMergedKeywordValue(card, 'impact', G, turnPlayerId) +
    getEffectiveMergedKeywordValue(card, 'impact+', G, turnPlayerId)
  );
}
