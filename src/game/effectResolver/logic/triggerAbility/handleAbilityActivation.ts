import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import {
  AbilityTiming,
  CardAbility,
  CardInstance,
  EffectAction,
  GameState,
  PendingAbility,
  TriggerSubstitutionEquivalenceGroup,
} from '@core-types';
import { ResolutionResult, ResolverContext, TriggerContext } from '../../types';
import { findCardById, getValidTargetsForAction } from '../../queries';
import { queueAbilityInstance } from '../../mutators/queueAbilityInstance';
import { getAllAbilities, isCardAbilitiesSuppressed } from '../../../selectors/cardRuntime';
import { moveCard } from '../../mutators/moveCard';
import { actionNeedsResolution, isInteractiveAction } from '../interactiveActions';
import { isHandBound } from '../isHandBound';
import { recordPublicReveal } from '../../mutators/recordPublicReveal';
import { applyAbilityReplacements } from './applyAbilityReplacements';
import { markAbilityUsed } from '../../mutators/markAbilityUsed';
import { hasActionField } from '../../queries/actionLike';
import { createResolutionDecision } from '../resolutionDecision';
import { abilityMayPauseOnDamage } from '../abilityMayPause';

/**
 * Core decision logic for activating/queuing an ability.
 */
export function handleAbilityActivation(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  pId: string,
  timing: AbilityTiming,
  context: TriggerContext,
  ctx?: ResolverContext,
  useBuffer: boolean = false,
): ResolutionResult | void {
  const replacementResult = applyAbilityReplacements(G, card, ability, pId, timing);
  const effectiveAbility = prepareLifeTriggerActivation(replacementResult.ability);
  const actions = effectiveAbility.actions as EffectAction[];
  const interactionRequired = checkInteractionRequired(effectiveAbility, actions);
  const queueRequired =
    checkQueueingRequired(G, effectiveAbility, interactionRequired, ctx) ||
    replacementResult.requiresQueue;

  if (queueRequired || useBuffer) {
    if (isSameBatchAbilityAlreadyQueued(G, effectiveAbility, pId, context)) {
      return;
    }
    queueAbility(
      G,
      card,
      effectiveAbility,
      pId,
      timing,
      context,
      useBuffer,
      replacementResult.originalCost,
      replacementResult.triggerSubstitutionEquivalenceGroups,
      replacementResult.activationWaiverId,
    );
    return;
  }

  if (ctx?.executeActions) {
    return executeImmediateAbility(G, card, effectiveAbility, pId, timing, context, ctx);
  }
}

/**
 * Refreshes a snapshotted combat life trigger immediately before its source
 * card group enters the pending queue. Trigger occurrence remains captured at
 * reveal time, while replacement providers, named OPT usage, and interactive
 * targets are derived from the current authoritative state.
 */
export function revalidateQueuedLifeTrigger(G: GameState, pending: PendingAbility): PendingAbility {
  if (!pending.lifeTriggerWindow || pending.ability.timing !== 'onTrigger') {
    return pending;
  }

  const card = findCardById(G, pending.sourceCardId);
  const originalAbility = card
    ? getAllAbilities(card, G).find(
        (candidate) => candidate.timing === 'onTrigger' && candidate.id === pending.ability.id,
      )
    : undefined;
  if (!card || !originalAbility) return pending;

  const context = pending.context ?? {
    playerId: pending.playerId,
    sourceCardId: pending.sourceCardId,
  };
  const replacementResult = applyAbilityReplacements(
    G,
    card,
    originalAbility,
    pending.playerId,
    'onTrigger',
  );
  return buildRevalidatedLifeTrigger(G, pending, card, context, replacementResult);
}

function buildRevalidatedLifeTrigger(
  G: GameState,
  pending: PendingAbility,
  card: CardInstance,
  context: TriggerContext,
  replacementResult: ReturnType<typeof applyAbilityReplacements>,
): PendingAbility {
  const effectiveAbility = prepareLifeTriggerActivation(replacementResult.ability);
  const actions = effectiveAbility.actions as EffectAction[];
  const decision = buildTriggerSubstitutionDecision(
    replacementResult.triggerSubstitutionEquivalenceGroups,
    effectiveAbility,
    pending.playerId,
  );

  return {
    ...pending,
    ability: cloneAbilityWithTargets(
      G,
      effectiveAbility,
      actions,
      pending.playerId,
      card.gameCardId,
      context,
    ),
    originalCost: replacementResult.originalCost,
    costPaid: !effectiveAbility.cost,
    preambleChecked: undefined,
    defaultDestinationZone: getQueuedDefaultDestination('onTrigger', card, actions, context),
    triggerSubstitutionDecision:
      'triggerSubstitutionDecision' in decision ? decision.triggerSubstitutionDecision : undefined,
  };
}

function isSameBatchAbilityAlreadyQueued(
  G: GameState,
  ability: CardAbility,
  playerId: string,
  context: TriggerContext,
): boolean {
  if (!ability.oncePerTurn && !ability.namedOPT) return false;

  const movementBatchId = context.movementBatchId ?? context.zoneChangeCause?.movementBatchId;
  if (!movementBatchId) return false;

  const isMatch = (pending: PendingAbility) => {
    const pendingBatchId =
      pending.context?.movementBatchId ?? pending.context?.zoneChangeCause?.movementBatchId;
    if (pending.playerId !== playerId || pendingBatchId !== movementBatchId) return false;
    if (pending.ability.id === ability.id) return true;
    return !!ability.namedOPT && pending.ability.namedOPT === ability.namedOPT;
  };

  return G.pendingAbilities.some(isMatch) || G.triggerBuffer.some(isMatch);
}

function recordRevealIfRequired(
  G: GameState,
  card: CardInstance,
  pId: string,
  timing: AbilityTiming,
): void {
  if (timing === 'onTrigger' || (resolveCardDefinition(card).type === 'event' && timing === 'onPlayed')) {
    recordPublicReveal(
      G,
      card.gameCardId,
      pId,
      timing === 'onTrigger' ? 'trigger' : 'revealEffect',
      timing,
    );
  }
}

function recordTriggerActivationIfRequired(
  G: GameState,
  ability: CardAbility,
  card: CardInstance,
  pId: string,
  timing: AbilityTiming,
): void {
  if (timing !== 'onTrigger') return;

  G.turnHistory.events.push({
    type: 'abilityActivated',
    abilityId: ability.id,
    playerId: pId,
    timing,
    sourceCardId: card.gameCardId,
  });
}

function executeImmediateAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  pId: string,
  timing: AbilityTiming,
  context: TriggerContext,
  ctx: ResolverContext,
): ResolutionResult | void {
  const actions = ability.actions as EffectAction[];
  recordRevealIfRequired(G, card, pId, timing);
  recordTriggerActivationIfRequired(G, ability, card, pId, timing);
  markAbilityUsed(G, ability, pId);

  const result = ctx.executeActions!(G, actions, card.gameCardId, pId, 0, context);

  if (typeof result === 'object' && 'status' in result) {
    return result;
  }
  return handleImmediateMovement(G, card, actions, timing, ctx);
}

function hasInteractiveCost(cost: CardAbility['cost']): boolean {
  return !!(
    cost?.discardRestrictions ||
    cost?.placeFromHandToSideline ||
    cost?.sidelineTarget ||
    typeof cost?.removeFromSidelineToRemoval === 'object'
  );
}

function checkInteractionRequired(ability: CardAbility, actions: EffectAction[]): boolean {
  if (actions.some(actionNeedsResolution)) return true;
  // Dynamic under-card destinations and reveal field overflow can pause without
  // a target-selection step. Queue them with an active resolution to resume.
  if (
    actions.some(
      (action) =>
        (hasActionField(action, 'target') &&
          (action.target === 'savedResult' || action.target === 'savedResultRemainder')) ||
        (action.type === 'placeUnder' && action.destinationTarget === undefined) ||
        (action.type === 'reveal' &&
          (action.destinationZone === 'frontLine' || action.destinationZone === 'energyLine')),
    )
  ) {
    return true;
  }
  if (ability.choices && ability.choices.length > 0) return true;
  if (hasInteractiveCost(ability.cost)) return true;
  if (abilityMayPauseOnDamage(ability)) return true;
  return false;
}

function checkQueueingRequired(
  G: GameState,
  ability: CardAbility,
  interactionRequired: boolean,
  ctx?: ResolverContext,
): boolean {
  if (interactionRequired) return true;
  if (ability.optional) return true;
  if (ability.cost) return true;
  if (mayNeedMoveReplacement(G, ability)) return true;
  if (G.activeResolution) return true;
  if (!ctx?.executeActions) return true;
  return false;
}

export function mayNeedMoveReplacement(G: GameState, ability: CardAbility): boolean {
  if (!ability.actions.some(isPotentiallyReplaceableMovementAction)) return false;
  if (
    G.fieldEffects.some(
      (effect) =>
        effect.type === 'replacementEffect' && effect.effectType === 'sidelinedToEnergyLine',
    )
  )
    return true;
  return [
    G.playerField.frontLine,
    G.playerField.energyLine,
    G.playerTwoField.frontLine,
    G.playerTwoField.energyLine,
  ].some((line) =>
    line.some(
      (card) =>
        card &&
        !isCardAbilitiesSuppressed(card, G) &&
        getAllAbilities(card, G).some(
          (candidate) =>
            candidate.departureReplacement ||
            candidate.actions.some(
              (action) =>
                action.type === 'replacementEffect' &&
                (action.effectType === 'moveToEnergyInstead' ||
                  action.effectType === 'placeTopDeckUnderInstead' ||
                  action.effectType === 'sidelineHandCardInstead' ||
                  action.effectType === 'raidTopSidelineInstead' ||
                  action.effectType === 'sidelineRaidTopInstead' ||
                  action.effectType === 'sidelineSourceInstead' ||
                  action.effectType === 'sidelineRaidBaseInstead'),
            ),
        ),
    ),
  );
}

// The effective value is chosen during resolution, after any preceding actions.
function canReduceBP(action: Extract<EffectAction, { type: 'modifyBP' }>): boolean {
  return (
    action.amount === undefined ||
    action.amount < 0 ||
    !!action.dynamicCount ||
    !!action.dynamicValue ||
    !!action.conditionalValue?.some((entry) => entry.value < 0)
  );
}

function isPotentiallyReplaceableMovementAction(action: EffectAction): boolean {
  if (action.type === 'sideline') return true;
  if (
    (action.type === 'moveToZone' || action.type === 'reveal') &&
    ['sidelined', 'removal', 'hand', 'deck', 'life', 'under'].includes(action.destinationZone ?? '')
  )
    return true;
  if (action.type === 'modifyBP') return canReduceBP(action);
  return false;
}

function queueAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  pId: string,
  timing: AbilityTiming,
  context: TriggerContext,
  useBuffer: boolean,
  originalCost?: CardAbility['cost'],
  triggerSubstitutionEquivalenceGroups?: TriggerSubstitutionEquivalenceGroup[],
  activationWaiverId?: string,
): void {
  const actions = ability.actions as EffectAction[];
  const reserveUsage = shouldReserveUsageOnQueue(timing, ability);
  if (reserveUsage) {
    markAbilityUsed(G, ability, pId);
  }
  const clonedAbility = cloneAbilityWithTargets(
    G,
    reserveUsage ? { ...ability, oncePerTurn: undefined, namedOPT: undefined } : ability,
    actions,
    pId,
    card.gameCardId,
    context,
  );

  const pendingInstance: PendingAbility = {
    ability: clonedAbility,
    sourceCardId: card.gameCardId,
    playerId: pId,
    context,
    originalCost,
    activationWaiverId,
    costPaid: !ability.cost,
    defaultDestinationZone: getQueuedDefaultDestination(timing, card, actions, context),
    defaultDestinationCause: getQueuedDefaultDestinationCause(timing, card, context),
    ...buildTriggerSubstitutionDecision(triggerSubstitutionEquivalenceGroups, ability, pId),
  };

  recordRevealIfRequired(G, card, pId, timing);

  if (useBuffer) {
    G.triggerBuffer.push(pendingInstance);
  } else {
    queueAbilityInstance(G, pendingInstance);
  }
}

function buildTriggerSubstitutionDecision(
  groups: TriggerSubstitutionEquivalenceGroup[] | undefined,
  ability: CardAbility,
  playerId: string,
): Pick<PendingAbility, 'triggerSubstitutionDecision'> | Record<string, never> {
  if (!groups) return {};

  return {
    triggerSubstitutionDecision: {
      ...createResolutionDecision(),
      family: 'triggerSubstitution',
      revision: 1,
      ownerId: playerId,
      orderedChoiceIds: ability.choices?.map((choice) => choice.id) ?? [],
      equivalenceGroups: groups,
    },
  };
}

function shouldReserveUsageOnQueue(timing: AbilityTiming, ability: CardAbility): boolean {
  if (
    timing !== 'bpIncreased' &&
    timing !== 'bpDecreased' &&
    timing !== 'onRevealed' &&
    timing !== 'onRevealedToDeckBottom'
  )
    return false;
  if (ability.optional) return false;
  return !!(ability.oncePerTurn || ability.namedOPT);
}

function normalizeActionForSpecialTrigger(
  action: EffectAction,
  isSpecialTrigger: boolean,
): EffectAction {
  if (
    !isSpecialTrigger ||
    !hasActionField(action, 'target') ||
    (action.target !== 'choice' && action.target !== 'opponentChoice')
  ) {
    return action;
  }

  const restrictions = hasActionField(action, 'restrictions') ? action.restrictions : undefined;
  return {
    ...action,
    restrictions: {
      ...restrictions,
      minSelection: restrictions?.minSelection ?? 1,
      maxSelection: restrictions?.maxSelection ?? 1,
    },
  } as EffectAction;
}

function prepareLifeTriggerActivation(ability: CardAbility): CardAbility {
  if (ability.timing !== 'onTrigger' || !ability.triggerType) return ability;
  // A first target picker already shows a decline action. Automatic, modal,
  // and Raid effects need a decision before doing work or falling back to hand.
  const requiresActivationPrompt =
    ability.triggerType === 'raid' ||
    !!ability.choices?.length ||
    !ability.actions[0] ||
    !isInteractiveAction(ability.actions[0]);
  return {
    ...ability,
    ...(requiresActivationPrompt ? { optional: true, confirmOptionalBeforeActions: true } : {}),
    actions:
      ability.triggerType === 'special'
        ? ability.actions.map((action) => normalizeActionForSpecialTrigger(action, true))
        : ability.actions,
  };
}

function cloneAbilityWithTargets(
  G: GameState,
  ability: CardAbility,
  actions: EffectAction[],
  pId: string,
  cardId: string,
  _context: TriggerContext,
): CardAbility {
  const isSpecialTrigger = ability.timing === 'onTrigger' && ability.triggerType === 'special';
  return {
    ...ability,
    actions: actions.map((action) => {
      const currentAction = normalizeActionForSpecialTrigger(action, isSpecialTrigger);
      if (
        hasActionField(currentAction, 'target') &&
        (currentAction.target === 'choice' || currentAction.target === 'opponentChoice')
      ) {
        return {
          ...currentAction,
          validTargets: getValidTargetsForAction(G, currentAction, pId, cardId, _context),
        };
      }
      return currentAction;
    }),
  };
}

function getQueuedDefaultDestination(
  timing: AbilityTiming,
  card: CardInstance,
  actions: EffectAction[],
  context: TriggerContext,
): string | undefined {
  if (timing === 'onTrigger') {
    return context.destinationZone || getDefaultDestination(timing, actions);
  }
  if (timing === 'onPlayed' && resolveCardDefinition(card).type === 'event') {
    return context.destinationZone || 'sidelined';
  }
  return undefined;
}

function getQueuedDefaultDestinationCause(
  timing: AbilityTiming,
  card: CardInstance,
  context: TriggerContext,
) {
  if (timing === 'onPlayed' && resolveCardDefinition(card).type === 'event') {
    return context.zoneChangeCause;
  }
  return undefined;
}

function getDefaultDestination(timing: AbilityTiming, actions: EffectAction[]): string | undefined {
  if (timing !== 'onTrigger') return undefined;
  return isHandBound(actions) ? 'hand' : 'sidelined';
}

function handleImmediateMovement(
  G: GameState,
  card: CardInstance,
  actions: EffectAction[],
  timing: AbilityTiming,
  ctx: ResolverContext,
): ResolutionResult | void {
  if (timing !== 'onTrigger') return;

  let destination = isHandBound(actions) ? 'hand' : 'sidelined';
  const destinationAction = actions.find((action) => hasActionField(action, 'destinationZone'));
  if (destinationAction) {
    destination = destinationAction.destinationZone ?? destination;
  }
  return moveCard(G, card.gameCardId, destination, undefined, ctx);
}
