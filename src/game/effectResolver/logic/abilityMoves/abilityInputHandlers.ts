import { settleTargetedLifeTriggerActivation } from '../triggerAbility/lifeTriggerActivationHistory';
import { compare } from '../../compare';
import { canPlaySelectedCardsInEmptySlots } from '../../queries/emptySlotPlay';
import { isWithinFieldSelectionStatSum } from '../../queries/fieldSelectionStatSum';
import {
  applyCandidateBpRangeModifiers,
  applyGroupedBpRangeModifiers,
} from '../../bpRangeModifiers';
import {
  GameState,
  INVALID_MOVE,
  CardInstance,
  EffectAction,
  CardAbility,
  CardRestrictions,
  PendingAbility,
  ResolutionDecisionToken,
} from '@core-types';
import {
  findCardById,
  getEffectiveRestrictions,
  matchesRestrictions,
  findCardContainer,
  isMoveGroupedCardsSelectionValid,
  targetMatchesSelectionRelation,
} from '../../queries';
import {
  hasRangeTargetGroups,
  matchesAnyRangeTargetGroupWithCapacity,
} from '../../queries/targetGroups';
import {
  GroupedTargetAction,
  hasActionField,
  TargetAction,
  withActionFields,
} from '../../queries/actionLike';
import { normalizeUnderCardRestrictions } from '../../queries/underCardVisibility';
import { matchesHandToSidelineRestrictions } from '../../queries/handToSidelineEnergy';
import { advanceOptionalFallback } from '../pendingAbility/optionalFallback';
import { moveCard } from '../../mutators/moveCard';
import { flushDeferredStackSplits } from '../../mutators/flushDeferredStackSplits';
import { logger as debugLogger } from '@engine/utils';
import {
  getCurrentRestTargetGroup,
  getCurrentRestTargetGroupIndex,
  getValidRestCostTargets,
  hasRestTargetGroups,
} from '../../queries/restTargetCost';
import { getCostTargetSelectionCount } from '../../queries/costTargetSelection';
import { reviseResolutionDecision } from '../resolutionDecision';
import { getMaxSelectionCount } from './counts';
import { selectAbilityChoice, finalizeChoiceSelection } from './handlers';
import { isValidTargetDecision } from './validators';
import { hasMandatoryHandMovement } from '../../queries/handDiscardSelection';
import { hasCommittedOptionalCost } from '../../queries/hasCommittedOptionalCost';
import { hasMandatoryRaidCompletion } from './raid/mandatoryRaidTrigger';
import { getValidTargetsForAction } from '../../queries/getValidTargetsForAction';
import { canCompleteSwapSelectionRelation } from '../../queries/swapSelectionRelation';
import { isOwnerChosenMove } from '../../queries/isOwnerChosenMove';
import {
  getRequiredTargetCandidates,
  hasOpeningRequiredFieldSelection,
} from '../../queries/targetSelectionMinimum';
import { hasSufficientTargetCandidates } from '../confirmAbilityTargets/targetSelectionPreflight';
import {
  canAffordTargetingTaxes,
  getTargetingTaxesForTargets,
  isTaxChoiceAction,
  getPendingTaxChoices,
} from '../../queries/targetingTaxes';

export { selectAbilityChoice, finalizeChoiceSelection };

function isOpponentTargetDecision(G: GameState): boolean {
  const active = G.activeResolution;
  const action = active?.ability?.actions[active.actionIndex ?? 0];
  return !!(
    G.stage === 'pickAbilityTarget' &&
    !active?.isPayingCost &&
    action &&
    hasActionField(action, 'target') &&
    action.target === 'opponentDecision'
  );
}

function isRaidHandChoice(G: GameState): boolean {
  const ability = G.pendingAbilities[0]?.ability;
  const active = G.activeResolution;
  return (
    ability?.timing === 'onTrigger' &&
    ability.triggerType === 'raid' &&
    G.stage === 'pickAbilityTarget' &&
    active?.ability?.actions[active.actionIndex ?? 0]?.type === 'raid'
  );
}

function paidMainSelfSideline(G: GameState, pending: PendingAbility | undefined): boolean {
  if (!pending?.preambleChecked || pending.ability.timing !== 'activateMain') return false;
  const cost = pending.ability.cost ?? pending.originalCost;
  return (
    cost?.sidelineSelf === true &&
    hasOpeningRequiredFieldSelection(pending.ability) &&
    findCardContainer(G, pending.sourceCardId)?.zone === 'sidelined'
  );
}

function hasCommittedAbilityContinuation(G: GameState): boolean {
  const pending = G.pendingAbilities[0];
  const ability = pending?.ability;
  if (paidMainSelfSideline(G, pending)) return true;
  // The Raid picker uses skipAbility for its normal Add to Hand branch.
  if (isRaidHandChoice(G)) return false;
  return (
    !!(ability?.optionalFallback || ability?.confirmOptionalBeforeActions) &&
    G.activeResolution?.phase !== 'AWAITING_OPTIONAL_CONFIRM'
  );
}

function isPaidDetachment(pending: PendingAbility, action: EffectAction): boolean {
  const { ability } = pending;
  // The optional payment was accepted at the hand prompt. The mandatory
  // base selection completes that payment, even on an optional ability.
  return !!(
    pending.costPaid &&
    ability.cost?.placeFromHandToSideline &&
    action.type === 'moveToZone' &&
    action.sourceZone === 'under' &&
    action.detachBase
  );
}

function isRequiredAbilityTarget(pending: PendingAbility, action: EffectAction): boolean {
  const { ability } = pending;
  return (
    (!ability.optional || isPaidDetachment(pending, action)) &&
    ability.timing !== 'onTrigger' &&
    hasActionField(action, 'target') &&
    (action.target === 'choice' || action.target === 'opponentChoice') &&
    getRequiredTargetCandidates(action, ability) > 0
  );
}

function hasRequiredAbilitySelection(G: GameState): boolean {
  const active = G.activeResolution;
  const pending = G.pendingAbilities[0];
  if (G.stage !== 'pickAbilityTarget' || !active || !pending) return false;
  if (active.isPayingCost && !active.unpaidTaxes?.length) return false;
  return hasRequiredSelectionAtAction(G, pending, active.actionIndex ?? 0);
}

function hasRequiredSelectionAtAction(G: GameState, pending: PendingAbility, actionIndex: number) {
  const { ability, playerId, sourceCardId, context } = pending;
  const action = ability.actions[actionIndex];
  if (!action || !isRequiredAbilityTarget(pending, action)) return false;
  const targets = getValidTargetsForAction(G, action, playerId, sourceCardId, context);
  return hasSufficientTargetCandidates(G, action, pending, targets);
}

function hasNonSkippableResolutionInput(G: GameState): boolean {
  const active = G.activeResolution;
  if (active?.scalarChoice?.affinityOptions) return true;

  const ability = G.pendingAbilities[0]?.ability;
  if (!active || !ability || ability.optional || ability.timing === 'onTrigger') return false;
  return hasRequiredContinuationInput(G.stage, active, ability);
}

function hasRequiredContinuationInput(
  stage: GameState['stage'],
  active: NonNullable<GameState['activeResolution']>,
  ability: CardAbility,
): boolean {
  if (stage === 'pickAbilityChoice') return hasRequiredModeChoice(active, ability);
  if (stage !== 'pickAbilityTarget' || active.isPayingCost) return false;
  if (active.executingPreChoiceActions) return true;
  // Allow decline when every remaining action depends on choosing a target here.
  return ability.actions.slice((active.actionIndex ?? 0) + 1).some(canResolveAfterZeroTargets);
}

function hasRequiredModeChoice(
  active: NonNullable<GameState['activeResolution']>,
  ability: CardAbility,
): boolean {
  if (!active.choices?.length) return false;
  if ((active.choiceSelectionLimit ?? 1) > 1) return true;
  const offeredIds = new Set(active.choices.map(({ id }) => id));
  return !ability.choices?.some((choice) => isNoEffectChoice(choice) && offeredIds.has(choice.id));
}

function isNoEffectChoice(choice: NonNullable<CardAbility['choices']>[number]): boolean {
  return (
    !choice.actions?.length &&
    !choice.cost &&
    !choice.choices?.length &&
    !choice.oncePerTurn &&
    !choice.namedOPTsToMark?.length
  );
}

function canResolveAfterZeroTargets(action: EffectAction): boolean {
  const requirement = action.executeIfCount;
  return !requirement || compare(0, requirement.operator, requirement.value);
}

export function canSkipPendingAbility(G: GameState): boolean {
  return (
    G.pendingAbilities.length > 0 &&
    !isDamageLifeSelection(G) &&
    !hasCommittedAbilityContinuation(G) &&
    !hasMandatoryRaidCompletion(G) &&
    !hasCommittedOptionalCost(G) &&
    !isOpponentTargetDecision(G) &&
    !hasNonSkippableResolutionInput(G) &&
    !hasRequiredAbilitySelection(G) &&
    !hasMandatoryHandMovement(G)
  );
}

function isDamageLifeSelection(G: GameState): boolean {
  const active = G.activeResolution;
  return (
    G.stage === 'pickAbilityTarget' &&
    !!active &&
    active.ability?.actions[active.actionIndex ?? 0]?.type === 'dealDamage' &&
    !active.isPayingCost
  );
}

function isDecliningLifeTrigger(G: GameState, pending: PendingAbility): boolean {
  return (
    pending.ability.timing === 'onTrigger' &&
    !!pending.ability.triggerType &&
    G.activeResolution?.phase === 'AWAITING_OPTIONAL_CONFIRM'
  );
}

function settleDeclinedLifeTriggerActivation(G: GameState, pending?: PendingAbility): void {
  const active = G.activeResolution;
  if (!pending || !active || G.stage !== 'pickAbilityTarget' || active.isPayingCost) return;
  if (active.ability?.id !== pending.ability.id || active.sourceCardId !== pending.sourceCardId) {
    return;
  }
  settleTargetedLifeTriggerActivation(G, pending, active.actionIndex ?? 0, false);
}

export function skipPendingAbility(G: GameState): { skipped: boolean } | typeof INVALID_MOVE {
  // The opponent owns this target decision, not the source ability. Even when
  // zero targets are allowed, they must confirm that selection so later actions run.
  if (!canSkipPendingAbility(G)) return INVALID_MOVE;

  const current = G.pendingAbilities[0];
  if (current && advanceOptionalFallback(G, current)) {
    return { skipped: true };
  }

  settleDeclinedLifeTriggerActivation(G, current);

  flushDeferredStackSplits(G);
  const pending = G.pendingAbilities.shift();
  if (pending && pending.defaultDestinationZone) {
    const source = findCardContainer(G, pending.sourceCardId);
    // Allow skip if in life, deck, or sidelined (for triggers that already moved to sideline)
    const validSourceZones = ['life', 'deck', 'sidelined', 'resolution'];
    if (source && validSourceZones.includes(source.zone)) {
      const declinedLifeTrigger = isDecliningLifeTrigger(G, pending);
      moveCard(
        G,
        pending.sourceCardId,
        declinedLifeTrigger ? 'sidelined' : pending.defaultDestinationZone,
      );
    }
  }

  G.activeResolution = undefined;
  return { skipped: true };
}

export function selectAbilityTarget(
  G: GameState,
  targetId: string,
  expectedDecision?: ResolutionDecisionToken,
): void | typeof INVALID_MOVE {
  const active = G.activeResolution;
  if (!active?.ability) {
    debugLogger.debug(`[TARGET_PICK] Rejected ${targetId}: no active resolution`);
    return INVALID_MOVE;
  }
  if (!isValidTargetDecision(G, expectedDecision)) return INVALID_MOVE;

  const previousTargets = active.targets ?? [];
  const targets = [...previousTargets];
  const index = targets.indexOf(targetId);
  if (index >= 0) {
    targets.splice(index, 1);
    removeLineMoveTarget(active, targetId);
    if (active.isPayingCost) updateCostTargetState(G, targets);
  } else if (addTargetWithLimit(G, targets, targetId)) return INVALID_MOVE;

  if (index < 0 && !canSelectTaxTargets(G, active, targets)) return INVALID_MOVE;
  active.targets = targets;
  refreshTaxFilteredTargets(G, active, previousTargets);
  reviseTargetDecision(active);
}

export function clearAbilityTargets(
  G: GameState,
  expectedDecision?: ResolutionDecisionToken,
): void | typeof INVALID_MOVE {
  const active = G.activeResolution;
  if (!active?.ability || !isValidTargetDecision(G, expectedDecision)) return INVALID_MOVE;
  const previousTargets = active.targets ?? [];
  active.targets = [];
  active.lineMoveOutcomes = [];
  refreshTaxFilteredTargets(G, active, previousTargets);
  reviseTargetDecision(active);
}

type TargetResolution = NonNullable<GameState['activeResolution']>;

function removeLineMoveTarget(active: TargetResolution, targetId: string): void {
  if (!active.lineMoveOutcomes) return;
  active.lineMoveOutcomes = active.lineMoveOutcomes.filter(
    (outcome) =>
      outcome.sourceId !== targetId && (outcome.kind !== 'swap' || outcome.partnerId !== targetId),
  );
}

function reviseTargetDecision(active: TargetResolution): void {
  if (active.resolutionDecision)
    active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
}

function getTaxChoiceAction(active: TargetResolution): TargetAction | undefined {
  if (active.isPayingCost) return;
  const action = active.ability?.actions[active.actionIndex ?? 0];
  return action && isTaxChoiceAction(action) ? action : undefined;
}

function getTargetingTaxContext(active: TargetResolution) {
  return {
    playerId: active.playerId || '0',
    sourceCardId: active.sourceCardId,
    turnPlayerId: active.turnPlayerId,
    context: active.context,
    action: getTaxChoiceAction(active),
  };
}

function canSelectTaxTargets(G: GameState, active: TargetResolution, targets: string[]): boolean {
  if (!getTaxChoiceAction(active)) return true;
  const context = getTargetingTaxContext(active);
  return canAffordTargetingTaxes(
    G,
    getTargetingTaxesForTargets(G, targets, context, active.paidTaxCardIds),
    context,
  );
}

function refreshTaxFilteredTargets(
  G: GameState,
  active: TargetResolution,
  previousTargets: string[],
): void {
  if (active.unpaidTaxes?.length) {
    active.validTargets = getPendingTaxChoices(
      G,
      active.playerId ?? '0',
      active.sourceCardId ?? '',
    );
    return;
  }
  const action = getTaxChoiceAction(active);
  if (!action) return;
  const context = getTargetingTaxContext(active);
  const targets = active.targets ?? [];
  const taxes = getTargetingTaxesForTargets(
    G,
    [...previousTargets, ...targets],
    context,
    active.paidTaxCardIds,
  );
  if (!taxes.length) return;
  const selection =
    getMaxSelectionCount(G, action, context.sourceCardId ?? '', context.playerId) === 1
      ? []
      : targets;
  active.validTargets = getValidTargetsForAction(
    G,
    action,
    context.playerId,
    context.sourceCardId,
    context.context,
    selection,
  );
}

function getTargetSelectionContext(active: NonNullable<GameState['activeResolution']>) {
  return {
    currentAction: active.ability!.actions[active.actionIndex || 0],
    //TODO - this is dangerous, investigate
    playerId: active.playerId || '0',
    sourceCardId: active.sourceCardId || '',
  };
}

function validateCardTarget(
  G: GameState,
  targetId: string,
  currentAction: EffectAction,
  targets: string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  const card = findCardById(G, targetId);
  if (!card) {
    debugLogger.debug(`[TARGET_PICK] Rejected ${targetId}: card not found`);
    return false;
  }

  if (!validateTargetMatch(G, card, currentAction, targets, playerId, sourceCardId)) {
    debugLogger.debug(
      `[TARGET_PICK] Rejected ${targetId}: target validation failed for action ${currentAction.type} (source=${sourceCardId}, player=${playerId})`,
    );
    return false;
  }

  return true;
}

function addTargetWithLimit(
  G: GameState,
  targets: string[],
  targetId: string,
): void | typeof INVALID_MOVE {
  const active = G.activeResolution!;
  if (active.isPayingCost) return handleCostTargetSelection(G, active, targets, targetId);

  const { currentAction, playerId, sourceCardId } = getTargetSelectionContext(active);
  const max = getMaxSelectionCount(G, currentAction, sourceCardId, playerId);
  if (max === 0) return INVALID_MOVE;

  if (active.validTargets && !active.validTargets.includes(targetId)) {
    debugLogger.debug(`[TARGET_PICK] Rejected ${targetId}: not in activeResolution.validTargets`);
    return INVALID_MOVE;
  }

  if (
    active.validTargets &&
    (currentAction.type === 'dealDamage' || !hasActionField(currentAction, 'target'))
  ) {
    return addActionTarget(
      targets,
      targetId,
      getMaxSelectionCount(G, currentAction, sourceCardId, playerId),
    );
  }

  const proposed = [...(max === 1 ? [] : targets), targetId];
  if (!isValidActionTargetSet(G, active, targetId, targets, proposed)) {
    return INVALID_MOVE;
  }

  return addActionTarget(targets, targetId, max);
}

function isValidActionTargetSet(
  G: GameState,
  active: TargetResolution,
  targetId: string,
  targets: string[],
  proposed: string[],
): boolean {
  const { currentAction, playerId, sourceCardId } = getTargetSelectionContext(active);
  return (
    canPlaySelectedCardsInEmptySlots(G, currentAction, playerId, proposed) &&
    isWithinFieldSelectionStatSum(G, currentAction, proposed, {
      sourceCardId,
      playerId,
      context: active.context,
    }) &&
    validateCardTarget(G, targetId, currentAction, targets, playerId, sourceCardId)
  );
}

function handleCostTargetSelection(
  G: GameState,
  active: NonNullable<GameState['activeResolution']>,
  targets: string[],
  targetId: string,
): void | typeof INVALID_MOVE {
  if (!active.validTargets?.includes(targetId)) return INVALID_MOVE;

  const maxCostSelections = getCostTargetSelectionCount(active, G);
  if (targets.length >= maxCostSelections) {
    if (maxCostSelections === 1) {
      targets[0] = targetId;
      return;
    }
    return INVALID_MOVE;
  }
  if (targets.includes(targetId)) return;
  targets.push(targetId);
  updateCostTargetState(G, targets);
}

function addActionTarget(
  targets: string[],
  targetId: string,
  max?: number,
): void | typeof INVALID_MOVE {
  if (max && targets.length >= max) {
    if (max === 1) {
      targets[0] = targetId;
      return;
    }
    return INVALID_MOVE;
  }
  targets.push(targetId);
}

function updateCostTargetState(G: GameState, targets: string[]): void {
  const active = G.activeResolution;
  const cost = getGroupedRestCost(active);
  if (!active || !cost) return;

  const group = getCurrentRestTargetGroup(cost, targets);
  active.costTargetGroupIndex = getCurrentRestTargetGroupIndex(cost, targets);
  active.costTargetGroupLabel = group?.label;

  if (!group) {
    active.validTargets = [];
    return;
  }

  const field = getActivePlayerField(G, active.playerId);
  active.validTargets = getValidRestCostTargets(G, field, cost, active.sourceCardId || '', targets);
}

function getGroupedRestCost(
  active: GameState['activeResolution'],
): NonNullable<CardAbility['cost']> | undefined {
  if (active?.unpaidTaxes?.length) return;
  const cost = active?.ability?.cost;
  if (!cost?.restTarget || !hasRestTargetGroups(cost)) return undefined;
  return cost;
}

function getActivePlayerField(G: GameState, playerId?: string) {
  if (playerId === '1') return G.playerTwoField;
  return G.playerField;
}

/**
 * A `swap` with a selection relation only accepts a pick that can still lead
 * to a complete selection whose swapped pair is legal and satisfies the
 * relation. This covers later-group picks, earlier-group picks that need a
 * matching partner in a remaining group, and single-partner swaps against the
 * implicit source.
 */
function matchesSwapSelectionRelationPick(
  G: GameState,
  action: EffectAction,
  card: CardInstance,
  targets: string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  if (action.type !== 'swap' || !action.selectionRelation || action.target === 'lastChosen') {
    return true;
  }
  const context = G.activeResolution?.context;
  return canCompleteSwapSelectionRelation(
    G,
    action,
    targets,
    card.gameCardId,
    playerId,
    sourceCardId,
    context,
    getValidTargetsForAction(
      G,
      withActionFields(action, { selectionRelation: undefined, chosenTargets: undefined }),
      playerId,
      sourceCardId,
      context,
    ),
  );
}

function validateTargetMatch(
  G: GameState,
  card: CardInstance,
  action: EffectAction,
  targets: string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  if (!hasActionField(action, 'target')) return false;
  const targetGroup = getTargetGroupForNextSelection(action, targets);
  if (hasActionField(action, 'targetGroups') && hasRangeTargetGroups(action)) {
    return validateRangeTargetGroupMatch(G, card, action, targets, playerId, sourceCardId);
  }

  // A selection limit of one replaces the current pick instead of appending,
  // so a swap relation pick is validated against the selection that remains.
  const replacesSelection =
    targets.length > 0 &&
    action.type === 'swap' &&
    !!action.selectionRelation &&
    getMaxSelectionCount(G, action, sourceCardId, playerId) === 1;
  const relationPrefix = replacesSelection ? [] : targets;

  if (targetGroup) {
    return (
      validateExactTargetGroupMatch(G, card, targetGroup, targets, playerId, sourceCardId) &&
      matchesSwapSelectionRelationPick(G, action, card, relationPrefix, playerId, sourceCardId)
    );
  }

  if (action.type === 'moveGroupedCards') {
    return validateMoveGroupedCardsMatch(G, card, action, targets, playerId, sourceCardId);
  }

  return (
    matchesSelectedCardRestrictions(G, card, action, targets, playerId, sourceCardId) &&
    matchesSwapSelectionRelationPick(G, action, card, relationPrefix, playerId, sourceCardId) &&
    targetMatchesSelectionRelation(
      G,
      hasActionField(action, 'selectionRelation') ? action.selectionRelation : undefined,
      relationPrefix,
      card,
    )
  );
}

type ActionRestrictions = CardRestrictions | undefined;

function matchesSelectedCardRestrictions(
  G: GameState,
  card: CardInstance,
  action: TargetAction,
  chosenTargets: string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  const baseRestrictions = getEffectiveRestrictions(
    G,
    action,
    sourceCardId,
    playerId,
    G.activeResolution?.context,
  );
  const originalRestrictions = applyCandidateBpRangeModifiers(
    G,
    baseRestrictions,
    playerId,
    sourceCardId,
    card,
  );
  const restrictions = normalizeRestrictionsForSelectedCard(G, card, originalRestrictions);
  const context = {
    G,
    playerId,
    sourceCardId,
    chosenTargets,
    actionType: action.type === 'playCard' ? action.type : undefined,
    isAreaEffect: isOwnerChosenMove(G, action, playerId, card.gameCardId),
  };
  const useHandSidelineProfile =
    action.type === 'moveToZone' && action.destinationZone === 'sidelined';
  if (
    useHandSidelineProfile
      ? matchesHandToSidelineRestrictions(G, card, restrictions, sourceCardId, playerId, context)
      : matchesRestrictions(card, restrictions, context)
  )
    return true;
  const container = findCardContainer(G, card.gameCardId);
  return container?.zone === 'under' && matchesRestrictions(card, originalRestrictions, context);
}

function validateRangeTargetGroupMatch(
  G: GameState,
  card: CardInstance,
  action: GroupedTargetAction,
  targets: string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  return matchesAnyRangeTargetGroupWithCapacity(
    G,
    action,
    sourceCardId,
    playerId,
    targets,
    card.gameCardId,
  );
}

function validateExactTargetGroupMatch(
  G: GameState,
  card: CardInstance,
  targetGroup: { restrictions?: CardRestrictions },
  targets: string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  if (!matchesTargetGroupZone(G, card, targetGroup)) return false;
  const baseRestrictions = normalizeRestrictionsForSelectedCard(G, card, targetGroup.restrictions);
  const restrictions = baseRestrictions
    ? applyGroupedBpRangeModifiers(G, baseRestrictions, playerId, sourceCardId, card)
    : undefined;

  return matchesRestrictions(card, restrictions, {
    G,
    playerId,
    sourceCardId,
    chosenTargets: targets,
  });
}

function validateMoveGroupedCardsMatch(
  G: GameState,
  card: CardInstance,
  action: Extract<EffectAction, { type: 'moveGroupedCards' }>,
  targets: string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  const nextTargets = [...targets, card.gameCardId];
  return (
    isMoveGroupedCardsSelectionValid(G, action, sourceCardId, playerId, nextTargets) ||
    action.groups.some((group) =>
      matchesRestrictions(card, group.restrictions, {
        G,
        playerId,
        sourceCardId,
        chosenTargets: targets,
      }),
    )
  );
}

function normalizeRestrictionsForSelectedCard(
  G: GameState,
  card: CardInstance,
  restrictions: ActionRestrictions,
): ActionRestrictions {
  const container = findCardContainer(G, card.gameCardId);
  return container?.zone === 'under' ? normalizeUnderCardRestrictions(restrictions) : restrictions;
}

function getTargetGroupForNextSelection(
  action: EffectAction,
  targets: string[],
): { restrictions?: CardRestrictions } | undefined {
  if (!hasActionField(action, 'targetGroups') || !action.targetGroups?.length) return undefined;

  let offset = 0;
  for (const group of action.targetGroups) {
    const count =
      'count' in group && typeof group.count === 'number'
        ? group.count
        : 'maxCount' in group
          ? group.maxCount
          : 0;
    if (targets.length < offset + count) return group;
    offset += count;
  }

  return undefined;
}

function matchesTargetGroupZone(
  G: GameState,
  card: CardInstance,
  targetGroup: { restrictions?: CardRestrictions },
): boolean {
  const zones = targetGroup.restrictions?.zones;
  if (!zones?.length) return true;

  const container = findCardContainer(G, card.gameCardId);
  return !!container && zones.some((zone) => zone === container.zone);
}
