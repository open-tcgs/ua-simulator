import { CardInstance, GameState } from '@core-types';
import { findCardById, findCardContainer } from '../../../queries';

/**
 * Finds the raid source card and the target card info.
 */
export function findRaidTarget(G: GameState, sourceId: string, targetId: string) {
  const raidCard = findCardById(G, sourceId);
  const targetInfo = findCardContainer(G, targetId);

  if (!targetInfo) {
    return { raidCard, targetInfo: null, targetCard: null, targetCardIndex: -1 };
  }

  const targetCard =
    targetInfo.container.find((c: CardInstance) => c.gameCardId === targetId) || null;
  const targetCardIndex = targetInfo.container.findIndex(
    (c: CardInstance) => c.gameCardId === targetId,
  );

  return {
    raidCard,
    targetInfo,
    targetCard,
    targetCardIndex,
  };
}
