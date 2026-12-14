import type { CardInstance, GameState } from '@core-types';
import { triggerAbilities } from './triggerAbility/triggerAbilities';
import type { ResolverContext } from '../types';

export type PublicRevealAbilityOptions = {
  playerId: string;
  turnPlayerId?: string;
  sourceCardId?: string;
  sourcePlayerId?: string;
  batchId?: number;
  from?: string;
  to?: string;
  context?: ResolverContext;
};

/** Queue abilities responding to the exact cards in one logical public reveal. */
export function queuePublicRevealAbilities(
  G: GameState,
  cards: readonly CardInstance[],
  options: PublicRevealAbilityOptions,
): void {
  if (
    cards.length === 0 ||
    (options.from !== 'deck' && options.from !== 'hand') ||
    !options.turnPlayerId
  )
    return;

  const batchNumber =
    options.batchId ?? (G.publicRevealBatchSequence = (G.publicRevealBatchSequence ?? 0) + 1);
  const batchId = `reveal-${batchNumber}`;
  const seenIds = new Set<string>();
  for (const card of cards) {
    if (seenIds.has(card.gameCardId)) continue;
    seenIds.add(card.gameCardId);
    triggerAbilities(
      G,
      'onRevealed',
      {
        playerId: options.playerId,
        turnPlayerId: options.turnPlayerId,
        sourceCardId: card.gameCardId,
        triggeringCardId: card.gameCardId,
        previousZone: options.from,
        revealCause: {
          batchId: batchNumber,
          sourceCardId: options.sourceCardId,
          sourcePlayerId: options.sourcePlayerId,
        },
        previousPlayerId: options.playerId,
        destinationZone: options.to,
        correlationId: batchId,
      },
      options.context,
      [card],
      true,
    );
  }
}
