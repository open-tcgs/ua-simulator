import {
  GameState,
  CardAbility,
  CardChoice,
  isStructurallyValidTriggerSubstitutionDecision,
} from '@core-types';
import { markNamedAbilityUsed } from '../../../mutators/turnHistory';
import {
  CHOICE_CONTINUE_TRIGGER,
  isAbilityCostChoice,
} from '../../triggerAbility/applyAbilityReplacements';

export function finalizeChoiceSelection(
  G: GameState,
  chosenBranch: CardChoice,
  pendingOverride?: GameState['pendingAbilities'][number],
) {
  const active = G.activeResolution!;
  const playerId = active.playerId || '0';
  const replacementProvenance = getReplacementProvenance(G, active, chosenBranch);

  if (chosenBranch.namedOPTsToMark) {
    for (const opt of chosenBranch.namedOPTsToMark) {
      markNamedAbilityUsed(G, playerId, opt);
    }
  }

  const hasChildren = hasChildChoices(chosenBranch);
  active.selectedChoiceId = hasChildren ? undefined : chosenBranch.id;

  // Update both the pending instance AND the active resolution
  const pending = pendingOverride || G.pendingAbilities[0];
  const baseAbility = pending?.ability || active.ability;
  if (!baseAbility) {
    throw new Error('finalizeChoiceSelection requires an active or pending ability');
  }
  const updatedAbility = buildChoiceResolvedAbility(
    baseAbility,
    chosenBranch,
    !active.preChoiceActionsComplete,
    pending,
  );
  const hasChoiceCost = !!chosenBranch.cost;

  if (pending) {
    pending.ability = updatedAbility;
    pending.costPaid = !hasChoiceCost;
    pending.preambleChecked = false;
    pending.replacementProvenance = replacementProvenance;
  }

  active.ability = updatedAbility;
  active.pendingActions = [...updatedAbility.actions];
  active.actionIndex = 0;
  active.choices = undefined;
  active.selectedChoiceIds = undefined;
  active.choiceSelectionMode = undefined;
  active.choiceSelectionLimit = undefined;
  active.triggerSubstitutionDecision = undefined;
  active.replacementProvenance = replacementProvenance;
  active.targets = [];
  active.validTargets = undefined;
  active.isPayingCost = false;
  setChoiceContinuationPhase(active, hasChildren, hasChoiceCost);
}

function hasChildChoices(choice: CardChoice): boolean {
  return !!choice.choices?.length;
}

function setChoiceContinuationPhase(
  active: NonNullable<GameState['activeResolution']>,
  hasChildren: boolean,
  hasCost: boolean,
) {
  if (hasChildren) {
    active.preChoiceActionsComplete = false;
    active.executingPreChoiceActions = false;
  }
  active.phase = hasCost ? 'CHECKING_COST' : hasChildren ? 'CHOOSING_BRANCH' : 'ITERATING_ACTIONS';
}

function getReplacementProvenance(
  G: GameState,
  active: NonNullable<GameState['activeResolution']>,
  chosenBranch: CardChoice,
) {
  if (chosenBranch.id === CHOICE_CONTINUE_TRIGGER) return undefined;

  const decision = active.triggerSubstitutionDecision;
  if (
    !isStructurallyValidTriggerSubstitutionDecision(
      decision,
      active.choices?.map((choice) => choice.id),
      active.ability?.choices?.map((choice) => choice.id),
    )
  )
    return undefined;

  const group = decision.equivalenceGroups.find((candidate) =>
    candidate.choiceIds.includes(chosenBranch.id),
  );
  if (!group) return undefined;

  return {
    family: 'triggerSubstitution' as const,
    decisionId: decision.decisionId,
    revision: decision.revision,
    ownerId: decision.ownerId,
    equivalenceGroupId: group.equivalenceGroupId,
    selectedChoiceId: chosenBranch.id,
  };
}

function buildChoiceResolvedAbility(
  baseAbility: CardAbility,
  chosenBranch: CardChoice,
  includeBaseActions: boolean,
  pending?: GameState['pendingAbilities'][number],
): CardAbility {
  const baseActions = includeBaseActions ? [...(baseAbility.actions || [])] : [];
  const newActions = [...baseActions, ...chosenBranch.actions];
  const isCostChoice = pending?.originalCost && isAbilityCostChoice(chosenBranch.id);

  return {
    ...baseAbility,
    actions: newActions,
    choices: chosenBranch.choices ?? [],
    ...(baseAbility.minChoices === 0
      ? { minChoices: undefined, maxChoices: undefined, choiceCountUpgrade: undefined }
      : {}),
    noValidChoiceContinuation: chosenBranch.noValidChoiceContinuation,
    // The preamble already recorded the activation before offering payment options.
    ...(isCostChoice
      ? { oncePerTurn: undefined }
      : { resolveActionsBeforeChoice: !!chosenBranch.choices?.length }),
    cost: chosenBranch.cost,
  };
}
