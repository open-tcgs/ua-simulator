import type { GameState } from '@core-types';
import { canMoveCardToZone } from './canMoveCardToZone';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { isTargetProtected } from './isTargetProtected';

export function canMoveAutomaticLineSource(
  G: GameState,
  playerId: string,
  sourceCardId?: string,
): boolean {
  if (!sourceCardId) return false;
  const source = findCardContainer(G, sourceCardId);
  const card = findCardById(G, sourceCardId);
  if (!card || source?.playerId !== playerId) return false;
  if (source.zone !== 'frontLine' && source.zone !== 'energyLine') return false;
  const destination = source.zone === 'frontLine' ? 'energyLine' : 'frontLine';
  const cause = { category: 'ability', sourceCardId, sourcePlayerId: playerId } as const;
  return (
    canMoveCardToZone(G, card, source, destination, cause) &&
    // The source joins automatically, so choose-only protection does not apply.
    !isTargetProtected(
      G,
      card,
      sourceCardId,
      playerId,
      'moveToZone',
      destination,
      'ability',
      undefined,
      true,
    )
  );
}
