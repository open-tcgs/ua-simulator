import type { GameState } from '@core-types';
import { compare } from '../compare';
import type { ConditionBranch, ConditionHandler } from './types';

export function publicTopReference(G: GameState, lookId: string) {
  const window = G.activeResolution?.deckWindows?.[lookId];
  if (window?.visibility !== 'reveal') return;
  return window.revealResult?.topCardReference;
}

export const revealedEnergyComparisonHandler: ConditionHandler<
  ConditionBranch<'revealedEnergyComparison'>
> = (G, condition) => {
  const left = publicTopReference(G, condition.lookId);
  const right = publicTopReference(G, condition.otherLookId);
  if (!left || !right || left.ownerId === right.ownerId) return false;
  // Each side uses its highest available value so complementary branches cannot both fire.
  const highest = (card: typeof left) =>
    Math.max(...card.requiredEnergyProfiles.map((p) => p.requiredEnergy));
  return compare(highest(left), condition.operator, highest(right));
};
