import { CardInstanceId, GameEvent, GameState } from '@core-types';

function eventMatchesCard(event: GameEvent, cardId: CardInstanceId): boolean {
  switch (event.type) {
    case 'sidelined':
    case 'paidAbilityAp':
    case 'movedToZone':
    case 'playedCard':
    case 'cardRested':
    case 'reveal':
      return event.cardId === cardId;
    default:
      return false;
  }
}

/**
 * Returns the last recorded owner for a card based on turn-history events.
 * This is used as a fallback when a card is in resolution without pending metadata.
 */
export function getLastKnownCardOwner(G: GameState, cardId: CardInstanceId): string | undefined {
  for (let index = G.turnHistory.events.length - 1; index >= 0; index--) {
    const event = G.turnHistory.events[index];
    if (eventMatchesCard(event, cardId)) {
      return event.playerId;
    }
  }
  return undefined;
}
