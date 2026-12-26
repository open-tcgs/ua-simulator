import type { GameState } from '../../types/gameState/state';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { recordMovedToZoneEvent, recordSidelinedEvent, snapshotCardIdentity } from './events';
import { transferWithinField } from './placement';

/** Apply the receipts of a validated discard to an isolated preview, without triggering abilities. */
export function projectHandTax(G: GameState, playerId: string, ids: string[]): GameState {
  const key = playerId === G.playerId ? 'playerField' : 'playerTwoField';
  const field = getPlayerField(G, playerId);
  const paid = new Set(ids);
  // The storage transfer can change visibility on cards that leave the hand.
  const projected = {
    ...field,
    hand: field.hand.map((card) => (paid.has(card.gameCardId) ? { ...card } : card)),
    sidelined: [...field.sidelined],
  };
  const next = {
    ...G,
    [key]: projected,
    activeResolution: G.activeResolution && { ...G.activeResolution },
    turnHistory: { ...G.turnHistory, events: [...G.turnHistory.events] },
  };
  const cause = {
    category: 'cost',
    movementBatchId: `preview-${G.turnHistory.events.length}`,
  } as const;
  for (const id of ids) {
    const card = projected.hand.find((candidate) => candidate.gameCardId === id)!;
    const snapshot = snapshotCardIdentity(next, card, playerId);
    // Real movement records the event between extraction and placement.
    const inTransit = {
      ...projected,
      hand: projected.hand.filter((candidate) => candidate !== card),
    };
    recordMovedToZoneEvent({ ...next, [key]: inTransit }, id, 'hand', 'sidelined', playerId, cause);
    transferWithinField(projected, id, 'hand', 'sidelined');
    recordSidelinedEvent(next, card, { playerId, zone: 'hand' }, undefined, cause, snapshot);
  }
  return next;
}
