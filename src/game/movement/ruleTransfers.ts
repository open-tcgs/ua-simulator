import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { cardStorage } from './cardStorage';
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
  const card = cardStorage.remove(field.sidelined, -1)[0];
  if (!card) return;
  cardStorage.insert(field.removal, [setCardVisibilityPublic(card)]);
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
    const discarded = cardStorage.remove(field.hand, -1)[0]!;
    cardStorage.insert(field[resolveCardDefinition(discarded).limitOverflowDestination ?? 'removal'], [
      setCardVisibilityPublic(discarded),
    ]);
  }
}
