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

function earlierChoice(current: Choice | undefined, candidate: Guard): Choice | undefined {
  if (typeof candidate === 'boolean') return current;
  return !current || candidate.batchId < current.batchId ? candidate : current;
}

// A failed alternative may still need input. Don't open a prompt until we know
// no sibling already satisfies the disjunction and no other guard blocks it.
function evaluateGuard(
  G: GameState,
  condition: CardCondition,
  test: (c: CardCondition) => boolean,
): Guard {
  if (condition.type === 'anyOf') {
    let pending: Choice | undefined;
    for (const branch of condition.conditions) {
      const result = evaluateGuard(G, branch, test);
      if (result === true) return true;
      pending = earlierChoice(pending, result);
    }
    return pending ?? false;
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
  let pending: Choice | undefined;
  for (const condition of conditions ?? []) {
    const result = evaluateGuard(G, condition, test);
    if (result === false) return false;
    pending = earlierChoice(pending, result);
  }
  return pending ?? true;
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
  // Check known failures above before preparing BP. An unfinished BP guard
  // can still rule out an otherwise pending energy comparison.
  const bpDecision = prepareBpReferenceConditions(G, action, playerId);
  if (bpDecision || result === true) return bpDecision;
  const resolved = evaluateGuards(
    G,
    action.conditions,
    pending.sourceCardId,
    playerId,
    pending.context,
  );
  if (typeof resolved !== 'boolean') return prepareEnergyComparison(G, resolved);
}

type Override = { conditions?: readonly CardCondition[] };
type TestGuards = (conditions: Override['conditions']) => Guard;

function firstMatchChoice(entries: readonly Override[] | undefined, test: TestGuards) {
  for (const entry of entries ?? []) {
    const result = test(entry.conditions);
    if (result !== false) return earlierChoice(undefined, result);
  }
}

function restrictionChoice(
  entries: readonly (Override & { restrictions: object })[] | undefined,
  test: TestGuards,
) {
  // Restrictions merge key by key. A later matching entry replaces only its own keys.
  const covered = new Set<string>();
  let pending: Choice | undefined;
  for (const entry of entries?.slice().reverse() ?? []) {
    if (!entry.conditions?.length) continue;
    const keys = Object.keys(entry.restrictions);
    if (keys.every((key) => covered.has(key))) continue;
    const result = test(entry.conditions);
    if (result === true) keys.forEach((key) => covered.add(key));
    else pending = earlierChoice(pending, result);
  }
  return pending;
}

export function prepareOverrideReferences(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  playerId: string,
): ResolutionResult | undefined {
  const { sourceCardId, context } = pending;
  const test: TestGuards = (conditions) =>
    evaluateGuards(G, conditions, sourceCardId, playerId, context);
  const count =
    'conditionalCount' in action
      ? firstMatchChoice(action.conditionalCount?.slice().reverse(), (conditions) =>
          evaluateGuards(G, conditions, sourceCardId, playerId),
        )
      : undefined;
  const value =
    'conditionalValue' in action
      ? firstMatchChoice(action.conditionalValue?.slice().reverse(), test)
      : undefined;
  const restrictions =
    'conditionalRestrictions' in action
      ? restrictionChoice(action.conditionalRestrictions, test)
      : undefined;
  const duration =
    action.type === 'modifyBP' ? firstMatchChoice(action.conditionalDuration, test) : undefined;
  const choice = [value, restrictions, duration].reduce<Choice | undefined>(
    (earliest, candidate) => earlierChoice(earliest, candidate ?? false),
    count,
  );
  if (choice) return prepareEnergyComparison(G, choice);
}
