import type { CardDefinition } from '../../../types/card/publicTypes';
import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { ActionZones, CardInstance, GameState, ZoneChangeCause } from '@core-types';
import { isCardAbilitiesSuppressed, isCardBaseSuppressed } from '../../selectors/cardRuntime';
import { findCardContainer } from './findCardContainer';
import { hasGrantedKeyword } from './cardKeywords';
import { isTurnLineMovementRestricted } from './isMovementRestricted';

type LineZone = 'frontLine' | 'energyLine';

function isLineZone(zone: string | undefined): zone is LineZone {
  return zone === 'frontLine' || zone === 'energyLine';
}

function hasImmobileKeyword(G: GameState, card: CardInstance): boolean {
  if (isCardAbilitiesSuppressed(card, G)) return false;
  return hasGrantedKeyword(card, 'immobile', G, G.turnPlayerId);
}

function isIntrinsicMovementSuppressed(G: GameState, card: CardInstance, ownerId: string): boolean {
  const source = findCardContainer(G, card.gameCardId);
  if (!source || !isLineZone(source.zone) || source.playerId !== ownerId) return false;
  return isCardAbilitiesSuppressed(card, G) || isCardBaseSuppressed(card, G);
}

function resolveLineDestination(
  sourceZone: LineZone,
  destinationZone: ActionZones | string | undefined,
): LineZone | undefined {
  if (destinationZone === 'otherLine') {
    return sourceZone === 'frontLine' ? 'energyLine' : 'frontLine';
  }
  return isLineZone(destinationZone) ? destinationZone : undefined;
}

function matchesAbilitySource(
  restriction: NonNullable<CardDefinition['intrinsicMovementRestriction']>,
  cardId: string,
  cause: ZoneChangeCause,
): boolean {
  return 'onlyByControllerAbility' in restriction || (!!cardId && cause.sourceCardId === cardId);
}

function isIntrinsicMovementBlocked(
  G: GameState,
  card: CardInstance,
  sourcePlayerId: string,
  destination: LineZone,
  cause: ZoneChangeCause | undefined,
  controllerId: string | undefined,
): boolean {
  const restriction = resolveCardDefinition(card).intrinsicMovementRestriction;
  if (!restriction) return false;
  if (restriction.destinationZone && restriction.destinationZone !== destination) return false;
  const permitted =
    cause?.category === 'ability' &&
    cause.sourcePlayerId === sourcePlayerId &&
    matchesAbilitySource(restriction, card.gameCardId, cause) &&
    (!controllerId || controllerId === sourcePlayerId);
  return !permitted && !isIntrinsicMovementSuppressed(G, card, sourcePlayerId);
}

export function isImmobileLineMovement(
  G: GameState,
  card: CardInstance,
  destinationZone: ActionZones | string | undefined,
  cause?: ZoneChangeCause,
  controllerId?: string,
): boolean {
  const source = findCardContainer(G, card.gameCardId);
  if (!source || !isLineZone(source.zone)) return false;
  const sourceZone = source.zone;
  const resolvedDestination = resolveLineDestination(sourceZone, destinationZone);
  if (!resolvedDestination || resolvedDestination === sourceZone) return false;
  if (isTurnLineMovementRestricted(G, card, source.playerId, sourceZone, resolvedDestination)) {
    return true;
  }
  if (
    isIntrinsicMovementBlocked(G, card, source.playerId, resolvedDestination, cause, controllerId)
  )
    return true;
  if (!hasImmobileKeyword(G, card)) return false;
  return true;
}
