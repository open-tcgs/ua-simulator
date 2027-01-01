import type { CardCondition, EffectAction, GameState, PendingAbility } from '@core-types';
import {
  pendingEnergyChoice,
  prepareEnergyComparison,
} from '../../../conditions/revealedEnergyComparison';
import { checkCondition } from '../../../queries/checkCondition';
import type { ResolutionResult, TriggerContext } from '../../../types';
import { prepareBpReferenceConditions } from '../../bpReference';

type Choice = NonNullable<ReturnType<typeof pendingEnergyChoice>>;
type Guard = boolean | Choice;

// A failed alternative may still need input. Don't open a prompt until we know
// no sibling already satisfies the disjunction and no other guard blocks it.
function evaluateGuard(
  G: GameState,
  condition: CardCondition,
  test: (c: CardCondition) => boolean,
): Guard {
  if (condition.type === 'anyOf') {
    let pending: Guard = false;
    for (const branch of condition.conditions) {
      const result = evaluateGuard(G, branch, test);
      if (result === true) return true;
      if (!pending) pending = result;
    }
    return pending;
  }
  if (condition.type === 'revealedEnergyComparison') {
    return pendingEnergyChoice(G, condition) ?? test(condition);
  }
  return test(condition);
}

function evaluateGuards(
  G: GameState,
  conditions: readonly CardCondition[] | undefined,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): Guard {
  const test = (c: CardCondition) => checkCondition(G, c, sourceCardId, playerId, context);
  let pending: Guard = true;
  for (const condition of conditions ?? []) {
    const result = evaluateGuard(G, condition, test);
    if (result === false) return false;
    if (pending === true) pending = result;
  }
  return pending;
}

export function prepareConditionReferences(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  playerId: string,
): ResolutionResult | undefined {
  // Only pending BP references can still change before the action runs.
  const references = G.activeResolution?.savedBpReferences;
  const guards = action.conditions?.filter(
    (condition) =>
      (condition.type !== 'bpMin' && condition.type !== 'lastMovedCardMatch') ||
      !condition.savedBpReferenceKey ||
      references?.[condition.savedBpReferenceKey]?.complete !== false,
  );
  const result = evaluateGuards(G, guards, pending.sourceCardId, playerId, pending.context);
  if (result === false) return;
  if (result !== true) return prepareEnergyComparison(G, result);
  return prepareBpReferenceConditions(G, action, playerId);
}

export function prepareCountReferences(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
): ResolutionResult | undefined {
  if (!('conditionalCount' in action) || !action.conditionalCount) return;
  // getEffectiveCount uses the last matching override. Earlier entries can't
  // affect the result once a later match is known.
  for (let i = action.conditionalCount.length - 1; i >= 0; i--) {
    const entry = action.conditionalCount[i];
    const result = evaluateGuards(G, entry.conditions, sourceCardId, playerId);
    if (result === true) return;
    if (result !== false) return prepareEnergyComparison(G, result);
  }
}
