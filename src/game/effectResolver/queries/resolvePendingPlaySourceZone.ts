import type { GameEvent, GameState } from '@core-types';

const DIRECT_PLAY_SOURCE_ZONES = new Set([
  'hand',
  'deck',
  'life',
  'sidelined',
  'frontLine',
  'energyLine',
]);

function normalizeZoneAlias(zone: string): string {
  if (zone === 'sideline') return 'sidelined';
  if (zone === 'removed') return 'removal';
  if (zone === 'field') return 'frontLine';
  return zone;
}

function getLastMovementIntoTemporaryZone(
  G: GameState,
  cardId: string,
): Extract<GameEvent, { type: 'movedToZone' }> | undefined {
  for (let index = G.turnHistory.events.length - 1; index >= 0; index--) {
    const event = G.turnHistory.events[index];
    if (event.type !== 'movedToZone' || event.cardId !== cardId) continue;
    if (event.to !== 'revealed' && event.to !== 'resolution') continue;
    return event;
  }
  return undefined;
}

function inferFromRevealHistory(G: GameState, cardId: string): string | undefined {
  for (let index = G.turnHistory.events.length - 1; index >= 0; index--) {
    const event = G.turnHistory.events[index];
    if (event.type !== 'reveal' || event.cardId !== cardId) continue;

    if (
      event.reason === 'lifeDamage' ||
      event.reason === 'trigger' ||
      event.timing === 'onTrigger'
    ) {
      return 'life';
    }
    if (event.reason === 'revealEffect') {
      return 'deck';
    }
  }
  return undefined;
}

function resolveFromTemporaryZoneHistory(G: GameState, cardId: string): string | undefined {
  const lastMovement = getLastMovementIntoTemporaryZone(G, cardId);
  if (lastMovement) {
    const normalizedFrom = normalizeZoneAlias(lastMovement.from);
    if (DIRECT_PLAY_SOURCE_ZONES.has(normalizedFrom)) {
      return normalizedFrom;
    }
  }

  if (
    G.activeResolution?.lastMovedCardId === cardId &&
    G.activeResolution.lastMovedCardSourceZone
  ) {
    const normalizedLastSource = normalizeZoneAlias(G.activeResolution.lastMovedCardSourceZone);
    if (DIRECT_PLAY_SOURCE_ZONES.has(normalizedLastSource)) {
      return normalizedLastSource;
    }
  }

  return inferFromRevealHistory(G, cardId);
}

export function resolvePendingPlaySourceZone(
  G: GameState,
  cardId: string,
  currentZone?: string,
): string | undefined {
  if (!currentZone) return undefined;

  const normalizedCurrentZone = normalizeZoneAlias(currentZone);
  if (DIRECT_PLAY_SOURCE_ZONES.has(normalizedCurrentZone)) {
    return normalizedCurrentZone;
  }

  if (normalizedCurrentZone !== 'revealed' && normalizedCurrentZone !== 'resolution') {
    return normalizedCurrentZone;
  }

  return resolveFromTemporaryZoneHistory(G, cardId);
}
