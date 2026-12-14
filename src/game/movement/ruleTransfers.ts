import type { Field } from '../../types/gameState/field';
import type { GameState } from '../../types/gameState/state';
import { resolveTurnPhase } from '../turnPhase';
import { setCardVisibilityPublic } from '../visibility';

/** The unselected legacy cost removes the last sidelined card and records only its cost receipt. */
export function payLastSidelinedCard(
  G: GameState,
  field: Field,
  playerId: string,
  sourceCardId: string,
): void {
  const card = field.sidelined.pop();
  if (!card) return;
  field.removal.push(setCardVisibilityPublic(card));
  G.turnHistory.events.push({
    type: 'movedToZone',
    cardId: card.gameCardId,
    from: 'sidelined',
    to: 'removal',
    playerId,
    phase: resolveTurnPhase(G),
    zoneChangeCause: {
      category: 'cost',
      kind: 'paidCost',
      sourceCardId,
      sourcePlayerId: playerId,
    },
  });
}

export function handLimitSourceId(playerId: string): string {
  return `system-hand-limit:${playerId}`;
}

/** Preserve the automatic hand-limit policy used by the legacy adapter. */
export function discardHandToLimit(field: Field, maxHandSize: number): void {
  while (field.hand.length > maxHandSize) {
    const discarded = field.hand.pop()!;
    field[discarded.limitOverflowDestination ?? 'removal'].push(setCardVisibilityPublic(discarded));
  }
}
