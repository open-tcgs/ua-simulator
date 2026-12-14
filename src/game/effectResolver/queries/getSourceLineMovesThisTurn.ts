import type { GameState } from '../../../types/gameState/state';

const FIELD_LINES = new Set(['frontLine', 'energyLine']);

export function getSourceLineMovesThisTurn(
  G: GameState,
  playerId: string,
  sourceCardId?: string,
): number {
  if (!sourceCardId) return 0;

  let count = 0;
  const { events } = G.turnHistory;
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (
      event.type !== 'movedToZone' ||
      event.playerId !== playerId ||
      event.cardId !== sourceCardId
    )
      continue;

    const fromLine = FIELD_LINES.has(event.from);
    const toLine = FIELD_LINES.has(event.to);
    // A departure or arrival bounds the current field stay for this exact instance.
    if (fromLine !== toLine) break;
    if (fromLine && event.from !== event.to) count++;
  }
  return count;
}
