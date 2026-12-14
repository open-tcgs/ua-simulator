import type { CardInstance, GameState } from '@core-types';
import { findCardContainer } from './findCardContainer';
import { getTurnPlayerId } from './getTurnPlayerId';
import { hasLiveEffectAbility } from './liveEffectProviders';

/** Derive the source's rule from live attachments, never a stored ready lock. */
export function hasConditionalReadyRestriction(
  G: GameState,
  card: CardInstance,
  ownerId: string,
): boolean {
  const container = findCardContainer(G, card.gameCardId);
  if (
    !container ||
    container.playerId !== ownerId ||
    (container.zone !== 'frontLine' && container.zone !== 'energyLine')
  )
    return false;

  return hasLiveEffectAbility(
    G,
    card,
    { playerId: ownerId, turnPlayerId: getTurnPlayerId(G) },
    { route: 'self', selectAbility: (ability) => !!ability.readyRestriction },
  );
}
