import { GameState, INVALID_MOVE, ResolutionDecisionToken, RestandApAction } from '@core-types';
import { resolvePendingAbilityQueue } from '../../effectResolver';
import { matchesRequiredActiveResolutionDecision } from './matchesRequiredActiveResolutionDecision';

export function confirmApRestand(
  G: GameState,
  playerID: string,
  accept: boolean,
  expectedDecision?: ResolutionDecisionToken,
) {
  const active = G.activeResolution;
  const action = getCurrentOptionalApRestandAction(G, playerID, expectedDecision);
  if (!active || !action) return INVALID_MOVE;

  const max = action.selectionMax ?? action.count ?? 1;
  active.selectedApIndices = accept ? [...(active.validApIndices ?? [])].slice(0, max) : [];
  return resolvePendingAbilityQueue(G, playerID, active.selectedApIndices.length);
}

function isOptionalRestandApAction(action?: {
  type: string;
  selectionMin?: number;
}): action is RestandApAction {
  return action?.type === 'restandAp' && (action.selectionMin ?? 0) === 0;
}

// Optional chaining in the fail-closed resolver guard is intentionally linear.
function getCurrentOptionalApRestandAction(
  G: GameState,
  playerID: string,
  expectedDecision: ResolutionDecisionToken | undefined,
): RestandApAction | undefined {
  const active = G.activeResolution;
  if (!active || active.playerId !== playerID) return undefined;
  if (!matchesRequiredActiveResolutionDecision(G, expectedDecision)) return undefined;
  const action = active.ability?.actions?.[active.actionIndex ?? 0];
  if (!isOptionalRestandApAction(action)) return undefined;
  return action;
}
