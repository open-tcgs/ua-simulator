import {
  CardChoice,
  EffectAction,
  GameState,
  PendingAbility,
  TriggerSubstitutionDecision,
} from '@core-types';
import { ResolutionResult } from '../../../types';
import { conditionsMet } from '../../../queries/conditions';
import { getValidChoices } from '../../../queries/getValidChoices';
import { markNamedAbilityUsed } from '../../../mutators/turnHistory';
import { finalizeChoiceSelection } from '../../abilityMoves/abilityInputHandlers';
import { hasActionField } from '../../../queries/actionLike';
import {
  consumeChoiceSelectionOverride,
  getChoiceSelectionOverride,
  CHOICE_CONVERSION_ACCEPT_ID,
  CHOICE_CONVERSION_DECLINE_ID,
} from './modalChoiceConversion';
import { reviseResolutionDecision } from '../../resolutionDecision';
import { startOptionalMenu } from '../../../optionalMenu';
import { buildSequentialChoiceChain } from '../choiceContinuation';
import { allocateOperationEffectId } from '../../../operationFieldEffects';
import {
  getInstanceChoiceScope,
  getScopedChoiceKey,
} from '../../../queries/instanceChoiceTurnLimits';

type ChoiceSelectionOverride = NonNullable<ReturnType<typeof getChoiceSelectionOverride>>;

/**
 * Phase: CHOOSING_BRANCH
 * Handles exclusive choice sets (e.g. "Choose one: Draw 1 or Burn 1").
 *
 * If interaction is needed, returns WAITING_FOR_INPUT.
 * If choice is made or not needed, transitions to ITERATING_ACTIONS and returns void.
 */
/**
 * Applies a choice to the pending ability and resolution state.
 */
function applyChoice(
  G: GameState,
  choice: CardChoice,
  pending: PendingAbility,
): ResolutionResult | void {
  finalizeChoiceSelection(G, choice, pending);
  return;
}

function applyAllChoices(G: GameState, choices: CardChoice[], pending: PendingAbility): void {
  const active = G.activeResolution!;
  const needsContinuation = choices.some((choice) => choice.choices?.length || choice.cost);
  if (needsContinuation) {
    finalizeChoiceSelection(G, buildSequentialChoiceChain(choices), pending);
    return;
  }

  for (const choice of choices) {
    for (const opt of choice.namedOPTsToMark ?? []) {
      // The choose-one path marks these in finalizeChoiceSelection. Keep the
      // choose-all conversion consistent with it for every selected branch.
      markNamedAbilityUsed(G, pending.playerId, opt);
    }
  }
  const baseAbility = pending.ability;
  const baseActions = active.preChoiceActionsComplete ? [] : baseAbility.actions || [];
  const updatedAbility = {
    ...baseAbility,
    actions: [...baseActions, ...choices.flatMap((choice) => choice.actions)],
    choices: [],
    noValidChoiceContinuation: undefined,
  };

  pending.ability = updatedAbility;
  active.selectedChoiceId = 'choose-all';
  active.ability = updatedAbility;
  active.pendingActions = [...updatedAbility.actions];
  active.actionIndex = 0;
  active.choices = undefined;
  active.targets = [];
  active.validTargets = undefined;
  active.isPayingCost = false;
  active.phase = 'ITERATING_ACTIONS';
}

function startChooseTwoSelection(
  G: GameState,
  choices: CardChoice[],
  pending: PendingAbility,
  activePlayerId: string,
  currentCount: number,
): ResolutionResult {
  const selectedChoiceIds = G.activeResolution?.selectedChoiceIds ?? [];
  const remainingChoices = choices.filter((choice) => !selectedChoiceIds.includes(choice.id));
  G.activeResolution = {
    ...G.activeResolution!,
    phase: 'CHOOSING_BRANCH',
    ability: pending.ability,
    choices: remainingChoices.map((c) => ({ id: c.id, description: c.description })),
    selectedChoiceIds,
    choiceSelectionMode: 'chooseTwo',
    choiceSelectionLimit: Math.min(2, choices.length),
    lastActionResultCount: currentCount,
  };

  return {
    status: 'WAITING_FOR_INPUT',
    stage: 'pickAbilityChoice',
    playerId: getChoicePlayerId(G, pending, activePlayerId, remainingChoices),
  };
}

function applyChoiceSelectionOverride(
  G: GameState,
  selectionOverride: ChoiceSelectionOverride | undefined,
  validChoices: CardChoice[],
  pending: PendingAbility,
  activePlayerId: string,
  currentCount: number,
): ResolutionResult | void {
  if (!selectionOverride) return;

  if (selectionOverride.to === 'chooseAll') {
    applyAllChoices(G, validChoices, pending);
    consumeChoiceSelectionOverride(G, selectionOverride);
    return;
  }

  consumeChoiceSelectionOverride(G, selectionOverride);
  return startChooseTwoSelection(G, validChoices, pending, activePlayerId, currentCount);
}

/**
 * Checks if the branch selection phase should be skipped.
 */
function shouldSkipBranchSelection(G: GameState, pending: PendingAbility): boolean {
  const { ability } = pending;
  return (
    !ability?.choices ||
    ability.choices.length === 0 ||
    (!!G.activeResolution?.selectedChoiceId &&
      G.activeResolution.choiceSelectionMode !== 'chooseTwo')
  );
}

function hasLookedCardResultSetup(pending: PendingAbility): boolean {
  return (
    pending.ability?.actions?.some((action) => action.type === 'useLookedCardsResult') ?? false
  );
}

function choicesDependOnLastMovedCard(pending: PendingAbility): boolean {
  return (
    pending.ability?.choices?.some((choice) =>
      choice.conditions?.some((condition) => condition.type === 'lastMovedCardMatch'),
    ) ?? false
  );
}

function getSavedTargetSetupKeys(actions: EffectAction[] | undefined): Set<string> {
  const keys = new Set<string>();
  for (const action of actions ?? []) {
    if (action.type === 'chooseTarget' && action.resultKey) {
      keys.add(action.resultKey);
    }
  }
  return keys;
}

function choiceConsumesSavedResult(choice: CardChoice, setupKeys: Set<string>): boolean {
  return choice.actions.some((action) => {
    if (!hasActionField(action, 'restrictions')) return false;
    const resultKey = action.restrictions?.savedResultKey;
    return !!resultKey && setupKeys.has(resultKey);
  });
}

function hasSavedTargetChoiceSetup(pending: PendingAbility): boolean {
  const setupKeys = getSavedTargetSetupKeys(pending.ability?.actions);
  if (setupKeys.size === 0) return false;
  return (
    pending.ability?.choices?.some((choice) => choiceConsumesSavedResult(choice, setupKeys)) ??
    false
  );
}

function hasDeckWindowChoiceSetup(pending: PendingAbility): boolean {
  const lookIds = new Set(
    pending.ability?.actions
      ?.filter((action) => action.type === 'lookAtTopDeck')
      .map((action) => action.lookId) ?? [],
  );
  if (lookIds.size === 0) return false;

  return (
    pending.ability?.choices?.some((choice) =>
      choice.actions.some(
        (action) => action.type === 'moveLookedCards' && lookIds.has(action.lookId),
      ),
    ) ?? false
  );
}

function activeCanRunPreChoiceActions(active: GameState['activeResolution']): boolean {
  if (!active) return false;
  if (active.preChoiceActionsComplete || active.executingPreChoiceActions) return false;
  if (active.selectedChoiceId) return false;
  return true;
}

function abilityHasPreChoiceActions(pending: PendingAbility): boolean {
  const { ability } = pending;
  if (!ability?.choices?.length || !ability.actions?.length) return false;
  return true;
}

function shouldRunPreChoiceActions(G: GameState, pending: PendingAbility): boolean {
  if (!activeCanRunPreChoiceActions(G.activeResolution)) return false;
  if (!abilityHasPreChoiceActions(pending)) return false;
  return (
    pending.ability.resolveActionsBeforeChoice ||
    (hasLookedCardResultSetup(pending) && choicesDependOnLastMovedCard(pending)) ||
    hasSavedTargetChoiceSetup(pending) ||
    hasDeckWindowChoiceSetup(pending) ||
    pending.ability.actions.some((action) => action.type === 'modifyChoiceSelectionMode')
  );
}

function startPreChoiceActions(G: GameState, pending: PendingAbility): void {
  const active = G.activeResolution!;
  active.phase = 'ITERATING_ACTIONS';
  active.executingPreChoiceActions = true;
  active.ability = pending.ability;
  active.pendingActions = [...pending.ability.actions];
  active.actionIndex = 0;
  active.choices = undefined;
  active.targets = [];
  active.validTargets = undefined;
}

function getChoicePlayerId(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  choices: CardChoice[],
): string {
  const opponentControlled = choices.some((choice) => choice.choicePlayer === 'opponent');
  if (!opponentControlled) return activePlayerId;
  const override = pending.ability.selfChoosesIf;
  if (override && conditionsMet(G, override, pending.sourceCardId, activePlayerId, pending.context))
    return activePlayerId;

  return G.playerId === activePlayerId ? G.playerTwoId! : G.playerId!;
}

/**
 * Rebinds the queued declaration to the current authoritative choice set. A
 * presenter must fall back if an unexpected filter makes the resolver-declared
 * grouping incomplete.
 */
function deriveCurrentTriggerSubstitutionDecision(
  pending: PendingAbility,
  validChoices: CardChoice[],
  decisionOwnerId: string,
): TriggerSubstitutionDecision | undefined {
  const declaration = pending.triggerSubstitutionDecision;
  if (!declaration) return undefined;

  const validChoiceIds = validChoices.map((choice) => choice.id);
  const validChoiceIdSet = new Set(validChoiceIds);
  const equivalenceGroups = declaration.equivalenceGroups
    .map((group) => ({
      ...group,
      choiceIds: group.choiceIds.filter((choiceId) => validChoiceIdSet.has(choiceId)),
    }))
    .filter((group) => group.choiceIds.length > 0);

  return {
    ...declaration,
    ownerId: decisionOwnerId,
    orderedChoiceIds: validChoiceIds,
    equivalenceGroups,
  };
}

function startBranchChoiceSelection(
  G: GameState,
  pending: PendingAbility,
  validChoices: CardChoice[],
  activePlayerId: string,
  currentCount: number,
): ResolutionResult {
  const decisionOwnerId = getChoicePlayerId(G, pending, activePlayerId, validChoices);
  const triggerSubstitutionDecision = deriveCurrentTriggerSubstitutionDecision(
    pending,
    validChoices,
    decisionOwnerId,
  );
  G.activeResolution = {
    ...G.activeResolution!,
    phase: 'CHOOSING_BRANCH',
    choices: validChoices.map((choice) => ({ id: choice.id, description: choice.description })),
    lastActionResultCount: currentCount,
    triggerSubstitutionDecision,
    resolutionDecision: triggerSubstitutionDecision
      ? {
          decisionId: triggerSubstitutionDecision.decisionId,
          revision: triggerSubstitutionDecision.revision,
        }
      : reviseResolutionDecision(G.activeResolution?.resolutionDecision),
  };
  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice', playerId: decisionOwnerId };
}

function resolveChoiceSelectionOverride(
  G: GameState,
  pending: PendingAbility,
  validChoices: CardChoice[],
  activePlayerId: string,
  currentCount: number,
): { handled: boolean; result?: ResolutionResult | void } {
  const active = G.activeResolution!;
  const conversionDecision = active.choiceSelectionMode;
  if (conversionDecision === 'awaitingChoiceConversion') {
    return {
      handled: true,
      result: { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice', playerId: activePlayerId },
    };
  }

  if (
    conversionDecision === 'choiceConversionAccepted' ||
    conversionDecision === 'choiceConversionDeclined'
  ) {
    const selectionOverride =
      conversionDecision === 'choiceConversionAccepted'
        ? getChoiceSelectionOverride(
            G,
            pending,
            activePlayerId,
            validChoices,
            active.pendingChoiceConversionEffectId,
          )
        : undefined;
    active.pendingChoiceConversionEffectId = undefined;
    active.choiceSelectionMode = undefined;
    return {
      handled: true,
      result: selectionOverride
        ? applyChoiceSelectionOverride(
            G,
            selectionOverride,
            validChoices,
            pending,
            activePlayerId,
            currentCount,
          )
        : resolveDefaultBranchSelection(G, pending, validChoices, activePlayerId, currentCount),
    };
  }

  const selectionOverride = getChoiceSelectionOverride(G, pending, activePlayerId, validChoices);
  if (!selectionOverride?.optionalOnUse) return { handled: false };

  return { handled: true, result: startChoiceConversion(G, selectionOverride, activePlayerId) };
}

function startChoiceConversion(
  G: GameState,
  selectionOverride: ChoiceSelectionOverride,
  activePlayerId: string,
): ResolutionResult {
  const active = G.activeResolution!;
  selectionOverride.id ??= allocateOperationEffectId(G, 'choice-conversion');
  active.pendingChoiceConversionEffectId = selectionOverride.id;
  active.choiceSelectionMode = 'awaitingChoiceConversion';
  active.choices = [
    {
      id: CHOICE_CONVERSION_ACCEPT_ID,
      description: `Convert to choose ${selectionOverride.to === 'chooseTwo' ? 'two' : 'all'}.`,
    },
    { id: CHOICE_CONVERSION_DECLINE_ID, description: 'Keep choose one.' },
  ];
  active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice', playerId: activePlayerId };
}

function resolveDefaultBranchSelection(
  G: GameState,
  pending: PendingAbility,
  validChoices: CardChoice[],
  activePlayerId: string,
  currentCount: number,
): ResolutionResult | void {
  if (validChoices.length === 1) return applyChoice(G, validChoices[0], pending);
  return startBranchChoiceSelection(G, pending, validChoices, activePlayerId, currentCount);
}

function getAvailableContinuation(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): CardChoice | undefined {
  const seen = new Set<string>();
  let candidate = pending.ability.noValidChoiceContinuation;
  while (candidate && !seen.has(candidate.id)) {
    seen.add(candidate.id);
    const candidatePending: PendingAbility = {
      ...pending,
      ability: { ...pending.ability, choices: [candidate] },
    };
    if (getValidChoices(G, candidatePending, activePlayerId).length > 0) return candidate;
    candidate = candidate.noValidChoiceContinuation;
  }
  return undefined;
}

// Bind instance-scoped limits before filtering so every existing selection path
// records them, including automatic, nested, and converted selections.
function bindChoiceTurnLimit(choice: CardChoice, scope: string): CardChoice {
  const key = getScopedChoiceKey(scope, choice.id);
  const children = bindChoiceTurnLimits(choice.choices, key);
  const continuation =
    choice.noValidChoiceContinuation && bindChoiceTurnLimit(choice.noValidChoiceContinuation, key);
  if (
    !choice.oncePerTurn &&
    children === choice.choices &&
    continuation === choice.noValidChoiceContinuation
  )
    return choice;
  return {
    ...choice,
    oncePerTurn: undefined,
    namedOPTsToMark: choice.oncePerTurn
      ? [...(choice.namedOPTsToMark ?? []), key]
      : choice.namedOPTsToMark,
    choices: children,
    noValidChoiceContinuation: continuation,
  };
}

function bindChoiceTurnLimits(
  choices: CardChoice[] | undefined,
  scope: string,
): CardChoice[] | undefined {
  const bound = choices?.map((choice) => bindChoiceTurnLimit(choice, scope));
  return bound?.some((choice, index) => choice !== choices?.[index]) ? bound : choices;
}

function bindPendingChoiceTurnLimits(G: GameState, pending: PendingAbility): void {
  const { ability, sourceCardId } = pending;
  const scope = getInstanceChoiceScope(sourceCardId, ability.id);
  const choices = bindChoiceTurnLimits(ability.choices, scope);
  const continuation =
    ability.noValidChoiceContinuation &&
    bindChoiceTurnLimit(ability.noValidChoiceContinuation, scope);
  if (choices === ability.choices && continuation === ability.noValidChoiceContinuation) return;
  pending.ability = { ...ability, choices, noValidChoiceContinuation: continuation };
  G.activeResolution!.ability = pending.ability;
}

export function handleChooseBranch(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  currentCount: number,
): ResolutionResult | void {
  if (shouldRunPreChoiceActions(G, pending)) return startPreChoiceActions(G, pending);

  if (shouldSkipBranchSelection(G, pending)) {
    G.activeResolution!.phase = 'ITERATING_ACTIONS';
    return;
  }

  bindPendingChoiceTurnLimits(G, pending);
  const validChoices = getValidChoices(G, pending, activePlayerId);

  if (validChoices.length === 0) {
    const continuation = getAvailableContinuation(G, pending, activePlayerId);
    if (continuation) {
      finalizeChoiceSelection(G, continuation, pending);
      return;
    }
    if (G.activeResolution!.preChoiceActionsComplete) {
      G.activeResolution!.actionIndex = pending.ability.actions.length;
    }
    G.activeResolution!.phase = 'ITERATING_ACTIONS';
    return;
  }

  if (pending.ability.minChoices === 0)
    return startOptionalMenu(G, pending, validChoices, currentCount);
  if (G.activeResolution!.choiceSelectionMode === 'chooseTwo') {
    return startChooseTwoSelection(G, validChoices, pending, activePlayerId, currentCount);
  }

  const overrideResolution = resolveChoiceSelectionOverride(
    G,
    pending,
    validChoices,
    activePlayerId,
    currentCount,
  );
  if (overrideResolution.handled) return overrideResolution.result;

  const selectionOverride = getChoiceSelectionOverride(G, pending, activePlayerId, validChoices);
  const overrideResult = applyChoiceSelectionOverride(
    G,
    selectionOverride,
    validChoices,
    pending,
    activePlayerId,
    currentCount,
  );
  if (selectionOverride) return overrideResult;

  return resolveDefaultBranchSelection(G, pending, validChoices, activePlayerId, currentCount);
}
