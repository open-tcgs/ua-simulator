import { resolveCardDefinition } from './selectors/cardDefinitionResolver';
import type { CardInstance } from '../types/card/publicTypes';
import type { CardLabelSnapshot } from '../types/gameEvent/cardLabelSnapshot';
import type { GameEvent } from '../types/gameEvent/schema';
import type { GameState } from '../types/gameState/state';

export function captureCardLabel(card: CardInstance): CardLabelSnapshot {
  return { name: resolveCardDefinition(card).name, baseRequiredEnergy: resolveCardDefinition(card).requiredEnergy };
}

export function redactPrivateDrawLabels(G: GameState, viewerId: string | null): GameState {
  const { events } = G.turnHistory;
  const isPrivateDraw = (event: GameEvent): event is Extract<GameEvent, { type: 'cardsDrawn' }> =>
    event.type === 'cardsDrawn' && event.playerId !== viewerId && !!event.drawnCards;
  if (!events.some(isPrivateDraw)) return G;

  return {
    ...G,
    turnHistory: {
      ...G.turnHistory,
      events: events.map((event) => {
        if (!isPrivateDraw(event)) return event;
        const publicDraw = { ...event };
        delete publicDraw.drawnCards;
        return publicDraw;
      }),
    },
  };
}
