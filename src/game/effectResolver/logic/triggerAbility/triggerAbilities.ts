import {
  AbilityTiming,
  CardAbility,
  CardInstance,
  EffectAction,
  FieldEffect,
  GameState,
} from '@core-types';
import { ResolutionResult, ResolverContext, TriggerContext } from '../../types';
import { nanoid } from 'nanoid';
import { collectTriggerCandidates, TriggerCandidate } from './collectTriggerCandidates';
import { processCardTriggers } from './processCardTriggers';
import { logger } from '@engine/utils';
import { findCardById, matchesRestrictions } from '../../queries';
import { conditionsMet } from '../../queries/conditions';
import { actionNeedsResolution } from '../interactiveActions';
import { queueAbilityInstance } from '../../mutators/queueAbilityInstance';
import { fieldEffectSources, liveEffectAbilities } from '../../queries/liveEffectProviders';
import { abilityMayPauseOnDamage } from '../abilityMayPause';
import { mayNeedMoveReplacement } from './handleAbilityActivation';
import { registerDelayedTrigger } from '../../reactionRegistrations';
import { clearResolvedFieldEffects, resolvedFieldEffects } from '../../resolvedFieldEffects';

/**
 * Combat life-damage is the only caller that may defer onTrigger Raid
 * prevalidation. All other trigger paths retain the existing eager behavior.
 */
export type TriggerAbilityOptions = {
  deferLifeTriggerPreValidation?: true;
  capturedLifeSource?: true;
  /** Grants owned by the source at its committed movement, before cleanup. */
  movementSourceGrants?: { cardId: string; abilities: readonly CardAbility[] };
};

const PHASE_TIMINGS = new Set<AbilityTiming>([
  'onTurnStart',
  'onMainPhaseEnd',
  'onAttackPhaseStart',
  'onOpponentAttackPhaseStart',
  'onCombatPhaseEnd',
  'onEndTurnPhaseStart',
  'onTurnEnd',
  'activateMain',
  'onCombatBegin',
  'duringYourTurn',
  'duringOpponentsTurn',
]);

function resolveTriggerTurnPlayerId(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext,
): string | undefined {
  if (context.turnPlayerId) return context.turnPlayerId;
  if (PHASE_TIMINGS.has(timing) && context.playerId) return context.playerId;
  return G.combatState?.attackerId ?? G.activeResolution?.turnPlayerId;
}

/** Activates a card's own timing without dispatching an event to observers. */
export function triggerSourceAbility(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext & { sourceCardId: string },
  ctx?: ResolverContext,
): void {
  const source = findCardById(G, context.sourceCardId);
  if (!source) return;
  context.correlationId ??= nanoid(8);
  context.turnPlayerId = resolveTriggerTurnPlayerId(G, timing, context);
  processCandidateChain(G, [{ card: source, pId: context.playerId }], timing, context, ctx);
}

/**
 * Scans for and triggers abilities based on a specific timing.
 * orchestrates between scanning (collectCandidates) and per-card processing.
 */
export function triggerAbilities(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext = { playerId: '0' },
  ctx?: ResolverContext,
  extraCards: CardInstance[] = [],
  useBuffer: boolean = false,
  options?: TriggerAbilityOptions,
): boolean | ResolutionResult {
  if (!context.correlationId) {
    context.correlationId = nanoid(8);
  }
  context.turnPlayerId = resolveTriggerTurnPlayerId(G, timing, context);
  const candidates = collectTriggerCandidates(G, timing, context, extraCards);
  restoreMovementSourceGrants(candidates, options);
  const triggerDeduplicationKeys = new Set<string>();
  consumeDelayedAbilityEffects(G, candidates);
  registerContinuousDelayedTriggers(G, timing, context);
  logger.debug(`triggerAbilities: Found ${candidates.length} candidates for ${timing}`);

  const delayedBeforeSource = processActivateMainDelayedTriggers(G, timing, context, ctx);
  if (delayedBeforeSource) return delayedBeforeSource;

  const shouldBuffer = useBuffer || hasCompletedRaidObserver(G, timing, context);
  const result = processCandidateChain(
    G,
    candidates,
    timing,
    context,
    ctx,
    shouldBuffer,
    options,
    triggerDeduplicationKeys,
  );
  if (typeof result === 'object' && 'status' in result) {
    return result;
  }

  const delayedAfterSource = processPostSourceDelayedTriggers(
    G,
    timing,
    context,
    ctx,
    shouldBuffer,
  );
  if (delayedAfterSource) return delayedAfterSource;

  logger.debug(
    `triggerAbilities: DONE. final pendingAbilities.length = ${G.pendingAbilities.length}`,
  );
  return G.pendingAbilities.length > 0;
}

function restoreMovementSourceGrants(
  candidates: TriggerCandidate[],
  options?: TriggerAbilityOptions,
): void {
  const grants = options?.movementSourceGrants;
  if (!grants) return;
  const source = candidates.find(
    ({ card, delayedAbilityEffect }) => !delayedAbilityEffect && card.gameCardId === grants.cardId,
  );
  if (source) source.card = { ...source.card, tempAbilities: [...grants.abilities] };
}

function processActivateMainDelayedTriggers(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext,
  ctx?: ResolverContext,
): ResolutionResult | undefined {
  if (timing !== 'activateMain') return undefined;

  const result = processDelayedTriggerEffects(G, timing, context, ctx);
  return typeof result === 'object' && 'status' in result ? result : undefined;
}

function processPostSourceDelayedTriggers(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext,
  ctx: ResolverContext | undefined,
  useBuffer: boolean,
): ResolutionResult | undefined {
  if (timing === 'activateMain') return undefined;
  const result = processDelayedTriggerEffects(G, timing, context, ctx, useBuffer);
  return typeof result === 'object' && 'status' in result ? result : undefined;
}

function consumeDelayedAbilityEffects(G: GameState, candidates: TriggerCandidate[]): void {
  const delayedEffects = new Set(
    candidates.flatMap((candidate) =>
      candidate.delayedAbilityEffect ? [candidate.delayedAbilityEffect] : [],
    ),
  );
  if (delayedEffects.size === 0) return;
  clearResolvedFieldEffects(
    G,
    (effect) => effect.type === 'delayedAbility' && delayedEffects.has(effect),
  );
}

function processCandidateChain(
  G: GameState,
  candidates: TriggerCandidate[],
  timing: AbilityTiming,
  context: TriggerContext,
  ctx?: ResolverContext,
  useBuffer: boolean = false,
  options?: TriggerAbilityOptions,
  triggerDeduplicationKeys: Set<string> = new Set<string>(),
): boolean | ResolutionResult {
  for (const candidate of candidates) {
    logger.debug(
      `triggerAbilities: Processing candidate ${candidate.card.gameCardId} for player ${candidate.pId}`,
    );
    const candidateContext = candidate.delayedAbilityEffect?.carriedActionResults
      ? { ...context, carriedActionResults: candidate.delayedAbilityEffect.carriedActionResults }
      : context;
    const result = processCardTriggers(
      G,
      candidate.card,
      candidate.pId,
      timing,
      candidateContext,
      ctx,
      useBuffer || candidate.delayedAbilityEffect?.triggerPlayerId !== undefined,
      options,
      triggerDeduplicationKeys,
      triggerSourceBasis(candidate, timing, context, options),
    );
    if (result === 'lifeCardSidelined') {
      dispatchLifeSidelineObservers(G, candidate, context, ctx);
    } else if (result) {
      return result;
    }
  }
  return true;
}

function dispatchLifeSidelineObservers(
  G: GameState,
  candidate: TriggerCandidate,
  context: TriggerContext,
  ctx?: ResolverContext,
): void {
  triggerAbilities(
    G,
    'onSidelined',
    {
      playerId: candidate.pId,
      turnPlayerId: context.turnPlayerId ?? G.turnPlayerId,
      triggeringCardId: candidate.card.gameCardId,
      previousZone: 'life',
      destinationZone: 'sidelined',
      previousPlayerId: candidate.pId,
      reason: context.reason ?? 'ability',
    },
    ctx,
    [],
    true,
  );
}

function triggerSourceBasis(
  candidate: TriggerCandidate,
  timing: AbilityTiming,
  context: TriggerContext,
  options?: TriggerAbilityOptions,
): 'live' | 'life' | 'captured' {
  if (candidate.delayedAbilityEffect || candidate.capturedRaidObserver) return 'captured';
  if (timing === 'whenRaidedOn' && candidate.card === context.triggeringCardPreviousState)
    return 'captured';
  if (options?.capturedLifeSource && candidate.card.gameCardId === context.sourceCardId)
    return 'life';
  return 'live';
}

type DelayedTriggerEffect = Extract<FieldEffect, { type: 'delayedTrigger' }>;
type DelayedTriggerAction = Extract<EffectAction, { type: 'delayedTrigger' }>;

function registerContinuousDelayedTriggers(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext,
): void {
  const activePlayerId = context.playerId || '0';
  const playerIds = [activePlayerId, activePlayerId === '0' ? '1' : '0'];

  for (const playerId of playerIds) {
    const sources = Array.from(getContinuousDelayedTriggerSources(G, playerId, context));
    for (const source of sources) {
      for (const action of source.actions) {
        registerContinuousDelayedTriggerAction(
          G,
          action,
          source.ability,
          source.card.gameCardId,
          playerId,
          timing,
        );
      }
    }
  }
}

function* getContinuousDelayedTriggerSources(
  G: GameState,
  playerId: string,
  context: TriggerContext,
): Iterable<{ card: CardInstance; ability: CardAbility; actions: DelayedTriggerAction[] }> {
  for (const card of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
    for (const ability of getContinuousObserverAbilities(G, card, playerId, context)) {
      yield {
        card,
        ability,
        actions: getValidDelayedTriggerActions(G, card, ability, playerId, context),
      };
    }
  }
}

function getContinuousObserverAbilities(
  G: GameState,
  card: CardInstance,
  playerId: string,
  context: TriggerContext,
  abilityId?: string,
) {
  return liveEffectAbilities(
    G,
    card,
    { playerId },
    {
      route: 'cardOnly',
      conditionContext: context,
      selectAbility: (ability) =>
        ability.timing === 'continuous' &&
        (abilityId === undefined || ability.id === abilityId) &&
        (!ability.oncePerTurn || !G.turnHistory.usedAbilities.includes(ability.id)),
      selectAction: (action) => action.type === 'delayedTrigger',
    },
  );
}

function getValidDelayedTriggerActions(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  context: TriggerContext,
): DelayedTriggerAction[] {
  return ability.actions.filter(
    (action): action is DelayedTriggerAction =>
      action.type === 'delayedTrigger' &&
      conditionsMet(G, action, card.gameCardId, playerId, context),
  );
}

function registerContinuousDelayedTriggerAction(
  G: GameState,
  action: DelayedTriggerAction,
  sourceAbility: CardAbility,
  sourceCardId: string,
  playerId: string,
  timing: AbilityTiming,
): void {
  const delayedAbility = action.delayedAbility;
  if (!delayedAbility) return;

  const effectTiming = action.abilityTiming ?? delayedAbility.timing;
  if (effectTiming !== timing) return;

  const observerId = action.abilityId ?? sourceAbility.id;
  registerDelayedTrigger(G, {
    type: 'delayedTrigger',
    timing: effectTiming,
    triggerEvent: action.triggerEvent,
    triggerRestrictions: action.triggerRestrictions,
    ability: delayedAbility,
    observerId,
    sourceCardId,
    playerId,
    duration: action.duration,
    ...(action.repeatUntilExpiry
      ? { repeatUntilExpiry: true as const }
      : { useLimit: action.useLimit ?? 1 }),
    oncePerTurn: sourceAbility.oncePerTurn,
    continuousSourceAbilityId: sourceAbility.id,
  });
}

function matchesDelayedTrigger(
  G: GameState,
  effect: DelayedTriggerEffect,
  timing: AbilityTiming,
  context: TriggerContext,
  card: CardInstance,
): boolean {
  return (
    effect.timing === timing &&
    (!effect.chosenTargetIds || effect.chosenTargetIds.includes(card.gameCardId)) &&
    effect.createdCorrelationId !== context.correlationId &&
    (effect.triggerEvent !== 'completedRaid' || context.completedRaidCardId === card.gameCardId) &&
    isDelayedTriggerEffectAvailable(G, effect, context) &&
    matchesRestrictions(card, effect.triggerRestrictions, {
      G,
      playerId: effect.playerId,
      sourceCardId: effect.sourceCardId,
      skipProtectionCheck: true,
    })
  );
}

function hasCompletedRaidObserver(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext,
): boolean {
  const cardId = context.completedRaidCardId;
  if (timing !== 'onPlayed' || !cardId || context.triggeringCardId !== cardId) return false;
  const card = findCardById(G, cardId);
  if (!card) return false;
  for (const effect of resolvedFieldEffects(G, 'delayedTrigger')) {
    if (
      effect.triggerEvent === 'completedRaid' &&
      matchesDelayedTrigger(G, effect, timing, context, card)
    ) {
      return true;
    }
  }
  return false;
}

function processDelayedTriggerEffects(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext,
  ctx?: ResolverContext,
  useBuffer = false,
): boolean | ResolutionResult {
  const triggeringCardId = context.triggeringCardId ?? context.sourceCardId;
  if (!triggeringCardId) return false;

  const triggeringCard = findCardById(G, triggeringCardId);
  if (!triggeringCard) return false;

  const effects = Array.from(resolvedFieldEffects(G, 'delayedTrigger'));
  for (const effect of effects) {
    if (!matchesDelayedTrigger(G, effect, timing, context, triggeringCard)) continue;

    consumeDelayedTriggerEffect(G, effect);
    markDelayedTriggerUsed(G, effect);
    const result = activateDelayedTriggerEffect(G, effect, context, ctx, useBuffer);
    if (typeof result === 'object' && 'status' in result) {
      return result;
    }
  }

  return G.pendingAbilities.length > 0;
}

function isDelayedTriggerEffectAvailable(
  G: GameState,
  effect: DelayedTriggerEffect,
  context: TriggerContext,
): boolean {
  if (effect.oncePerTurn && G.turnHistory.usedAbilities.includes(effect.observerId)) return false;
  if (!effect.continuousSourceAbilityId) return true;

  const source = Array.from(
    fieldEffectSources(G, effect.playerId, ['frontLine', 'energyLine']),
  ).find((card) => card.gameCardId === effect.sourceCardId);
  if (!source) return false;
  const ability = getContinuousObserverAbilities(
    G,
    source,
    effect.playerId,
    context,
    effect.continuousSourceAbilityId,
  ).next().value;
  if (!ability) return false;

  return getValidDelayedTriggerActions(G, source, ability, effect.playerId, context).some(
    (action) => {
      const delayedAbility = action.delayedAbility;
      const effectTiming = action.abilityTiming ?? delayedAbility?.timing;
      const observerId = action.abilityId ?? ability.id;

      return (
        observerId === effect.observerId &&
        effectTiming === effect.timing &&
        !!delayedAbility &&
        delayedAbility.id === effect.ability.id
      );
    },
  );
}

function consumeDelayedTriggerEffect(G: GameState, effect: DelayedTriggerEffect): void {
  if (effect.repeatUntilExpiry) return;
  const remainingUses = (effect.useLimit ?? 1) - 1;
  if (remainingUses <= 0) {
    clearResolvedFieldEffects(G, (candidate) => candidate === effect);
    return;
  }

  effect.useLimit = remainingUses;
}

function markDelayedTriggerUsed(G: GameState, effect: DelayedTriggerEffect): void {
  if (!effect.oncePerTurn) return;
  markDelayedTriggerAbilityIdUsed(G, effect.observerId);
  if (effect.continuousSourceAbilityId) {
    markDelayedTriggerAbilityIdUsed(G, effect.continuousSourceAbilityId);
  }
}

function markDelayedTriggerAbilityIdUsed(G: GameState, abilityId: string): void {
  if (G.turnHistory.usedAbilities.includes(abilityId)) return;
  G.turnHistory.usedAbilities.push(abilityId);
}

function activateDelayedTriggerEffect(
  G: GameState,
  effect: DelayedTriggerEffect,
  context: TriggerContext,
  ctx: ResolverContext | undefined,
  useBuffer: boolean,
): ResolutionResult | void {
  const ability = effect.ability;
  const actions = ability.actions as EffectAction[];
  const bufferRaidObserver = useBuffer && effect.triggerEvent === 'completedRaid';

  if (bufferRaidObserver || requiresDelayedAbilityQueue(G, ability, actions, ctx)) {
    queueDelayedAbility(G, effect, ability, context, bufferRaidObserver);
    return;
  }

  const executeActions = ctx?.executeActions;
  if (!executeActions) return;

  const result = executeActions(G, actions, effect.sourceCardId, effect.playerId, 0, context);
  if (typeof result === 'object' && 'status' in result) {
    return result;
  }
}

function requiresDelayedAbilityQueue(
  G: GameState,
  ability: CardAbility,
  actions: EffectAction[],
  ctx?: ResolverContext,
): boolean {
  if (ability.optional) return true;
  if (ability.cost) return true;
  if (ability.choices?.length) return true;
  if (actions.some(actionNeedsResolution)) return true;
  if (mayNeedMoveReplacement(G, ability)) return true;
  if (abilityMayPauseOnDamage(ability, actions)) return true;
  if (G.activeResolution) return true;
  return !ctx?.executeActions;
}

function queueDelayedAbility(
  G: GameState,
  effect: DelayedTriggerEffect,
  ability: CardAbility,
  context: TriggerContext,
  useBuffer: boolean,
): void {
  const pending = {
    ability,
    sourceCardId: effect.sourceCardId,
    playerId: effect.playerId,
    context,
    costPaid: !ability.cost,
  };
  if (useBuffer) {
    G.triggerBuffer.push(pending);
  } else {
    queueAbilityInstance(G, pending);
  }
}
