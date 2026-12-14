import { getRevealedEnergy } from '../queries/getRevealedEnergy';
import type { ConditionBranch, ConditionHandler } from './types';

function matchesProgression(values: number[], step: number) {
  return values.every((value, index) => value === values[0] + step * index);
}

function isFullReveal(ids: readonly string[] | undefined, count: number): ids is readonly string[] {
  return ids?.length === count && new Set(ids).size === count;
}

export const revealedEnergyPatternHandler: ConditionHandler<
  ConditionBranch<'revealedEnergyPattern'>
> = (G, condition, sourceCardId) => {
  const { lookId, count, patterns } = condition;
  const window = G.activeResolution?.deckWindows?.[lookId];
  const ids = window?.revealResult?.cardIds;
  if (window?.visibility !== 'reveal' || !isFullReveal(ids, count)) return false;

  const snapshots = getRevealedEnergy(G, lookId, sourceCardId);
  const values: number[] = [];
  for (const id of ids) {
    const value = snapshots.get(id);
    if (value === undefined) return false;
    values.push(value);
  }
  values.sort((a, b) => a - b);
  return patterns.some((pattern) => matchesProgression(values, pattern === 'consecutive' ? 1 : 0));
};
