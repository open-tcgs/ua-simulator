import type { GameEvent, GameState } from '@core-types';

/** Apply an actual movement receipt to the currently resolving ability. */
export function trackMovementEvent(G: GameState, event: GameEvent): void {
  const active = G.activeResolution;
  if (!active) return;
  if (event.type !== 'movedToZone' && event.type !== 'sidelined') return;
  if (event.zoneChangeCause?.category === 'rule') return;

  active.lastMovedCardId = event.cardId;
  active.lastMovedCardSourceVisibility = undefined;
  if (event.type === 'movedToZone') {
    active.lastMovedCardSourceZone = event.from;
    active.lastMovedCardCurrentBp = event.currentBpBeforeMove;
    active.lastMovedCardCurrentRequiredEnergy = event.currentRequiredEnergyBeforeMove;
  } else {
    active.lastMovedCardSourceZone = 'field';
    active.lastMovedCardCurrentBp = undefined;
    active.lastMovedCardCurrentRequiredEnergy = undefined;
  }
}
