import type { AbilityCost, CardInstance, CardsUnder, GameState } from '@core-types';
import { findCardById } from './findCardById';
import { getPlayerField } from './getPlayerField';
import { matchesRestrictions } from './matchesRestrictions';
import { normalizeUnderCardRestrictions } from './underCardVisibility';

export interface DetachFromUnderCandidate {
  parentCard: CardInstance;
  card: CardsUnder;
}

/**
 * Returns eligible attached under-cards (paired with their host card) for a
 * `detachFromUnder` ability cost. Defaults to `sourceCard` (`scope: 'self'`);
 * `scope: 'field'` scans all characters/sites on the player's field.
 */
export function getDetachFromUnderCandidates(
  G: GameState,
  detachCost: NonNullable<AbilityCost['detachFromUnder']>,
  sourceCardId: string,
  playerId: string,
): DetachFromUnderCandidate[] {
  const restrictions = normalizeUnderCardRestrictions(detachCost.restrictions);
  const parents =
    detachCost.scope === 'field'
      ? (() => {
          const field = getPlayerField(G, playerId);
          return [...field.frontLine, ...field.energyLine];
        })()
      : (() => {
          const sourceCard = findCardById(G, sourceCardId);
          return sourceCard ? [sourceCard] : [];
        })();

  return parents.flatMap((parentCard) =>
    (parentCard.cardsUnder ?? [])
      .filter((card) =>
        matchesRestrictions(card, restrictions, {
          G,
          sourceCardId,
          playerId,
          skipProtectionCheck: true,
        }),
      )
      .map((card) => ({ parentCard, card })),
  );
}
