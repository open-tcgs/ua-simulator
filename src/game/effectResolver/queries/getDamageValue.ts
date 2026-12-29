import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState } from '@core-types';
import { getEffectiveDamageKeywordValue, getEffectiveMergedKeywordValue } from './cardKeywords';

export function getDamageValue(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  const fixedDamage = getEffectiveDamageKeywordValue(card, G, turnPlayerId);
  const extraDamage = getEffectiveMergedKeywordValue(card, 'damage+', G, turnPlayerId);
  const baseDamage = resolveCardDefinition(card).damage === 0 ? 0 : 1;
  return Math.max(baseDamage, fixedDamage) + extraDamage;
}
