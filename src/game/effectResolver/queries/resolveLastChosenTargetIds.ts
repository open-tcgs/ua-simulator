import { GameState } from '@core-types';

export function sameTargets(left: string[] | undefined, right: string[]): boolean {
  return (
    !!left && left.length === right.length && left.every((target, index) => target === right[index])
  );
}

/**
 * Resolves the card IDs for 'lastChosen' targeting and conditions.
 *
 * In sequential interactive prompts, when an interactive step is confirmed,
 * its staged targets are recorded into `targetHistory`. When evaluating gating
 * conditions during action execution (or matching chosen reference properties),
 * if the current targets match the latest history entry and earlier history exists,
 * this resolves to `history.at(-2)` (the prior confirmed choice).
 *
 * If no matching history entry exists or history is empty, it falls back
 * to `history.at(-1)` or `currentTargets`.
 */
export function resolveLastChosenTargetIds(G: GameState): string[] {
  if (!G.activeResolution) return [];
  const history = G.activeResolution.targetHistory ?? [];
  const latestTargets = history.at(-1);
  const currentTargets = G.activeResolution.targets ?? [];

  // When current targets match the latest history entry and earlier history exists,
  // we are resolving during/after an interactive step whose targets were just recorded.
  // The referenced "lastChosen" choice prior to this step is history.at(-2).
  if (history.length > 1 && sameTargets(latestTargets, currentTargets)) {
    return history.at(-2)!;
  }

  // If current targets are present and do not match the latest history entry,
  // currentTargets represents the active selection (or synthetic test selection).
  if (currentTargets.length > 0 && !sameTargets(latestTargets, currentTargets)) {
    return currentTargets;
  }

  // If latest history entry is present and non-empty, return it.
  if (latestTargets && latestTargets.length > 0) {
    return latestTargets;
  }

  return currentTargets;
}
