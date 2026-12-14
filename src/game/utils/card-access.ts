import type { CardDefinitionLike, CardInstanceLike } from '../../types/card/publicTypes';

/**
 * Adapter for definition-like card identity (shared across all instances).
 */
export function getCardDefinitionId(card: CardDefinitionLike): string {
  return card.cardNumber;
}

/**
 * Adapter for instance-like card identity (unique per in-game copy).
 */
export function getCardInstanceId(card: CardInstanceLike): string {
  return card.gameCardId;
}

export function isSameCardDefinition(a: CardDefinitionLike, b: CardDefinitionLike): boolean {
  return getCardDefinitionId(a) === getCardDefinitionId(b);
}

export function isSameCardInstance(a: CardInstanceLike, b: CardInstanceLike): boolean {
  return getCardInstanceId(a) === getCardInstanceId(b);
}
