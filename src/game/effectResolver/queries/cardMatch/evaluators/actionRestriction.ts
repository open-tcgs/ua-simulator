import { optionalCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import type { CardInstance, CardRestrictions, GameState } from '@core-types';
import { matchesAffinity } from '@engine/utils';
import { someResolvedFieldEffect } from '../../../resolvedFieldEffects';
import { findCardById } from '../../findCardById';

export function checkActionRestriction(
  card: CardInstance,
  restrictions: CardRestrictions,
  G?: GameState,
): boolean {
  const query = restrictions.hasActionRestriction;
  if (!query) return true;
  if (!G) return false;

  const matchesGrant = (effect: {
    targetCardIds?: string[];
    sourceCardId: string;
    sourceAffinities?: string;
  }) => {
    if (!effect.targetCardIds?.includes(card.gameCardId)) return false;
    if (!query.sourceRestrictions) return true;
    // Older saved games only have the source ID.
    const affinities = effect.sourceAffinities ?? optionalCardDefinition(findCardById(G, effect.sourceCardId))?.affinities;
    return matchesAffinity(affinities, query.sourceRestrictions.affinity);
  };

  return (
    (query.kinds.includes('attack') &&
      someResolvedFieldEffect(
        G,
        'attackingRestriction',
        (effect) => effect.playerAttackLimit === undefined && matchesGrant(effect),
      )) ||
    (query.kinds.includes('block') &&
      someResolvedFieldEffect(
        G,
        'blockingRestriction',
        (effect) => !effect.blockingScope && !effect.attackerRestrictions && matchesGrant(effect),
      ))
  );
}
