import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardType, GameState } from '@core-types';
import type { CardInstance } from '../../atoms/runtimeCard';
import { hasEffectiveCardType } from './effectiveCardType';
import { checkCardMatch } from './checkCardMatch';

const CARD_TYPES: readonly CardType[] = ['character', 'event', 'site', 'AP'];

/** Snapshot additional effective types while the card is still in its source zone. */
export function getPlayedAsTypes(
  G: GameState,
  card: CardInstance | null,
  playerId: string,
): CardType[] | undefined {
  if (!card) return undefined;
  const effectiveTypes = CARD_TYPES.filter(
    (type) =>
      type !== resolveCardDefinition(card).type &&
      hasEffectiveCardType(G, card, type, {
        matchesPrintedRestrictions: (targetCard, restrictions, sourceCardId) =>
          checkCardMatch(targetCard, restrictions, {
            G,
            playerId,
            sourceCardId,
            skipEffectiveType: true,
          }),
      }),
  );

  return effectiveTypes.length > 0 ? effectiveTypes : undefined;
}
