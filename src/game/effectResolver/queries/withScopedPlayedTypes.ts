import type { CardDefinition } from '../../../types/card/publicTypes';
import type { CardInstance, CardRestrictions, GameEvent, GameState } from '@core-types';
import { checkCardMatch } from './checkCardMatch';
import { hasEffectiveCardType } from './effectiveCardType';

function collectRestrictionTypes(
  restrictions: CardRestrictions,
  out = new Set<CardDefinition['type']>(),
): Set<CardDefinition['type']> {
  if (restrictions.type) out.add(restrictions.type);
  for (const branch of restrictions.anyOf ?? []) {
    collectRestrictionTypes(branch, out);
  }
  return out;
}

export function withScopedPlayedTypes(
  G: GameState,
  event: Extract<GameEvent, { type: 'playedCard' }>,
  playedCard: CardInstance | null | undefined,
  baseTypes: CardDefinition['type'][],
  restrictions: CardRestrictions,
  sourceCardId: string | undefined,
  playerId: string,
): CardDefinition['type'][] {
  if (!playedCard || !sourceCardId) return baseTypes;
  const types = [...baseTypes];
  for (const requiredType of collectRestrictionTypes(restrictions)) {
    if (
      !types.includes(requiredType) &&
      hasEffectiveCardType(G, playedCard, requiredType, {
        zone: event.originalSourceZone ?? event.zone,
        evaluatingSourceCardId: sourceCardId,
        scopedOnly: true,
        use: 'playHistory',
        matchesPrintedRestrictions: (
          targetCard,
          targetRestrictions,
          providerSourceCardId,
          ownerId,
        ) =>
          checkCardMatch(targetCard, targetRestrictions, {
            G,
            playerId: ownerId ?? playerId,
            sourceCardId: providerSourceCardId,
            skipEffectiveType: true,
          }),
      })
    ) {
      types.push(requiredType);
    }
  }
  return types;
}
