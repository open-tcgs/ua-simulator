import type { CardInstance, FieldEffect, GameState } from '@core-types';
import { findCardContainer } from './findCardContainer';
import { resolvedFieldEffects, someResolvedFieldEffect } from '../resolvedFieldEffects';

export function isMovementRestricted(
  G: GameState,
  card: CardInstance,
  playerId: string,
  to: string,
  cause?: { category?: string; sourcePlayerId?: string },
  sourceZoneOverride?: string,
): boolean {
  const from =
    sourceZoneOverride ??
    (cause ? findCardContainer(G, card.gameCardId)?.zone : getManualMovementSource(to));
  if (!from) return false;
  for (const effect of resolvedFieldEffects(G, 'movementRestriction')) {
    if (blocksMovementBetweenZones(effect, card, playerId, from, to, cause)) return true;
  }
  return false;
}

/** Checks a turn-specific line lock for the card's current controller. */
export function isTurnLineMovementRestricted(
  G: GameState,
  card: CardInstance,
  playerId: string,
  from: string,
  to: string,
): boolean {
  return (
    G.turnPlayerId === playerId &&
    someResolvedFieldEffect(
      G,
      'movementRestriction',
      (effect) =>
        effect.scope === 'targetTurnLineMovement' &&
        movementRestrictionMatchesPlayer(effect, playerId) &&
        movementRestrictionMatchesCard(effect, card) &&
        movementRestrictionMatchesZones(effect, from, to),
    )
  );
}

function getManualMovementSource(destination: string): string | undefined {
  if (destination === 'frontLine') return 'energyLine';
  if (destination === 'energyLine') return 'frontLine';
  return undefined;
}

function blocksMovementBetweenZones(
  effect: Extract<FieldEffect, { type: 'movementRestriction' }>,
  card: CardInstance,
  playerId: string,
  from: string,
  to: string,
  cause?: { category?: string; sourcePlayerId?: string },
): boolean {
  return (
    movementRestrictionMatchesPlayer(effect, playerId) &&
    movementRestrictionMatchesCard(effect, card) &&
    movementRestrictionMatchesZones(effect, from, to) &&
    movementRestrictionMatchesCause(effect, cause)
  );
}

function movementRestrictionMatchesCause(
  effect: Extract<FieldEffect, { type: 'movementRestriction' }>,
  cause?: { category?: string; sourcePlayerId?: string },
): boolean {
  if (!effect.scope) return !cause?.category;
  return (
    effect.scope === 'ownAbility' &&
    (cause?.category === 'ability' || cause?.category === 'cost') &&
    cause.sourcePlayerId === effect.playerId
  );
}

function movementRestrictionMatchesPlayer(
  effect: Extract<FieldEffect, { type: 'movementRestriction' }>,
  playerId: string,
): boolean {
  return getMovementRestrictionPlayerId(effect) === playerId;
}

function getMovementRestrictionPlayerId(
  effect: Extract<FieldEffect, { type: 'movementRestriction' }>,
): string {
  if (effect.targetPlayer === 'self') return effect.playerId;
  return effect.playerId === '0' ? '1' : '0';
}

function movementRestrictionMatchesCard(
  effect: Extract<FieldEffect, { type: 'movementRestriction' }>,
  card: CardInstance,
): boolean {
  return !effect.targetCardIds?.length || effect.targetCardIds.includes(card.gameCardId);
}

function movementRestrictionMatchesZones(
  effect: Extract<FieldEffect, { type: 'movementRestriction' }>,
  from: string,
  to: string,
): boolean {
  if (effect.sourceZone && effect.sourceZone !== from) return false;
  if (effect.destinationZone && effect.destinationZone !== to) return false;

  return true;
}
