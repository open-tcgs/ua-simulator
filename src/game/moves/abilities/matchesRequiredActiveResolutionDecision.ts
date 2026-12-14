import {
  GameState,
  ResolutionDecisionToken,
  matchesActiveResolutionDecisionToken,
} from '@core-types';

export function matchesRequiredActiveResolutionDecision(
  G: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): boolean {
  return (
    !!G.activeResolution?.resolutionDecision && matchesActiveResolutionDecision(G, expectedDecision)
  );
}

function matchesActiveResolutionDecision(
  G: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): boolean {
  return matchesActiveResolutionDecisionToken(G.activeResolution, G.stage ?? '', expectedDecision);
}
