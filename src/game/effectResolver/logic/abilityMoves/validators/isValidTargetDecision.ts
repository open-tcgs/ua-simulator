import {
  GameState,
  ResolutionDecisionToken,
  matchesActiveResolutionDecisionToken,
} from '@core-types';

export function isValidTargetDecision(
  G: GameState,
  expected: ResolutionDecisionToken | undefined,
): boolean {
  const active = G.activeResolution!;
  if ((G.pendingPrePlayEvent || active.replacementProvenance) && !active.resolutionDecision) {
    return false;
  }
  return matchesActiveResolutionDecisionToken(active, G.stage ?? '', expected);
}
