import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState, ZoneChangeCause } from '@core-types';
import { canEnterFieldZone } from './canEnterFieldZone';
import { isImmobileLineMovement } from './isImmobileLineMovement';
import { isMovementRestricted } from './isMovementRestricted';

/** Legality of a concrete movement destination, independently of capacity. */
export function canMoveCardToZone(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  destination: string,
  cause?: ZoneChangeCause,
): boolean {
  return (
    !(resolveCardDefinition(card).type === 'site' && destination === 'frontLine') &&
    canEnterFieldZone(G, card, source.playerId, destination) &&
    !isImmobileLineMovement(G, card, destination, cause) &&
    (!cause || !isMovementRestricted(G, card, source.playerId, destination, cause, source.zone))
  );
}
