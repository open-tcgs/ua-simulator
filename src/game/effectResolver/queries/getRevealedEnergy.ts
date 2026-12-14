import type { GameState } from '../../../types/gameState/state';

function getDeckWindowRevealBatchId(G: GameState, lookId: string | undefined) {
  if (lookId === undefined) return;
  return G.activeResolution?.deckWindows?.[lookId]?.revealResult?.historyBatchId;
}

export function getRevealedEnergy(G: GameState, lookId: string | undefined, sourceCardId: string) {
  const energy = new Map<string, number>();
  const batchId = getDeckWindowRevealBatchId(G, lookId);
  if (batchId === undefined) return energy;

  for (const event of G.turnHistory.events) {
    if (event.type !== 'reveal' || event.batchId !== batchId || event.sourceCardId !== sourceCardId)
      continue;

    const snapshot = event.cardSnapshot;
    if (snapshot) {
      energy.set(event.cardId, snapshot.effectiveRequiredEnergy ?? snapshot.baseRequiredEnergy);
    }
  }
  return energy;
}
