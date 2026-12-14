import { CardInstance, GameState } from '@core-types';
import { getPower, getEffectiveRequiredEnergy } from '../effectResolver/queries';
import { getEffectiveCardName } from '../effectResolver/queries/getEffectiveCardName';
import type { RevealCardSnapshot } from '../../types/gameEvent/reveal';
import { getPrintedRaidSnapshot } from '@engine/utils';

export function recordUnderCardReveal(
  G: GameState,
  cards: CardInstance[],
  sourceCardId: string,
  playerId: string,
  from: 'under' | 'sidelined' = 'under',
) {
  if (!cards.length) return;
  const batchId = (G.publicRevealBatchSequence = (G.publicRevealBatchSequence ?? 0) + 1);
  for (const card of cards) {
    const cardSnapshot: RevealCardSnapshot = {
      cardNumber: card.cardNumber,
      name: card.name,
      effectiveName: getEffectiveCardName(G, card, playerId),
      baseBp: card.power ?? undefined,
      effectiveBp: typeof card.power === 'number' ? getPower(card, G, playerId) : undefined,
      baseRequiredEnergy: card.requiredEnergy,
      effectiveRequiredEnergy: getEffectiveRequiredEnergy(G, card, playerId),
      apCost: card.apCost,
      type: card.type,
      color: card.color,
      affinities: card.affinities,
      ...getPrintedRaidSnapshot(card),
    };
    G.turnHistory.events.push({
      type: 'reveal',
      cardId: card.gameCardId,
      playerId,
      sourceCardId,
      from,
      cardSnapshot,
    });

    const revealRecord = {
      cardId: card.gameCardId,
      playerId,
      timestamp: Date.now(),
      batchId,
      sourceCardId,
    };

    G.lastPublicReveal = revealRecord;
    if (!G.publicReveals) G.publicReveals = [];
    G.publicReveals.push(revealRecord);
  }
}
