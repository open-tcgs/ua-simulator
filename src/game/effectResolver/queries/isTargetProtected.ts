import type { CardDefinition } from '../../../types/card/publicTypes';
import { optionalCardDefinition, resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { TargetingProtectionFieldEffect } from '../../../types/gameState/fieldEffects/targetingProtection';
import {
  AbilityTiming,
  CardInstance,
  EffectAction,
  GameState,
  ProtectionRule,
  ProtectionSource,
  ProtectedAction,
} from '@core-types';
import type { ProtectionOperationContext } from '../../../types/rules/protection';
import { projectResolvedCardAttributes } from '../../attributes/projectLegacyResolvedAttributes';
import { checkCardMatch } from './checkCardMatch';
import { findCardById } from './findCardById';
import { matchesRestrictions } from './matchesRestrictions';
import { conditionsMet } from './conditions';
import { findCardContainer } from './findCardContainer';
import { fieldEffectCards, liveEffectAbilities } from './liveEffectProviders';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { PASSIVE_SCAN_ZONES } from '../logic/zoneScanConfig';
import { getPlayerField } from './getPlayerField';
import { getRecordedPlaySourceZone } from '../mutators/playedCardHistory';

type ProtectionSourceContext = 'ability' | 'battle' | 'cost';
type ProtectionTargetAction = Extract<EffectAction, { type: 'grantTargetingProtection' }>;

function getGrantProtectionRules(action: ProtectionTargetAction): ProtectionRule[] {
  return Array.isArray(action.protections) ? action.protections : [];
}

function getCandidateProtectionRules(
  G: GameState,
  sourceCard: CardInstance | null,
  sourceCardId: string | undefined,
  action: ProtectionTargetAction,
  mode: 'block' | 'tax',
  actionType?: string,
  destinationZone?: string,
  sourceContext?: ProtectionSourceContext,
  isAreaEffect?: boolean,
  operationContext?: ProtectionOperationContext,
): ProtectionRule[] {
  return getGrantProtectionRules(action).filter((rule) =>
    ruleCanApplyWithoutCondition(
      G,
      sourceCard,
      sourceCardId,
      rule,
      mode,
      actionType,
      destinationZone,
      sourceContext,
      isAreaEffect,
      operationContext,
    ),
  );
}

function passiveProtectionActionCanApply(
  G: GameState,
  action: ProtectionTargetAction,
  passiveCard: CardInstance,
  passiveOwnerId: string,
  targetCard: CardInstance,
  turnPlayerId: string,
): boolean {
  return (
    conditionsMet(G, action, passiveCard.gameCardId, passiveOwnerId, {
      playerId: passiveOwnerId,
      turnPlayerId,
    }) && passiveProtectionActionTargetsCard(G, passiveCard, passiveOwnerId, targetCard, action)
  );
}

/**
 * Checks if a target card is protected from being chosen by a source card's effects.
 * @param G The current game state.
 * @param targetCard The card being targeted.
 * @param sourceCardId The card instance ID of the card originating the effect.
 * @param playerId The player ID of the player activating the effect.
 * @returns true if the card is protected.
 */
export function isTargetProtected(
  G: GameState,
  targetCard: CardInstance,
  sourceCardId: string | undefined,
  playerId: string,
  actionType?: string,
  destinationZone?: string,
  sourceContext: ProtectionSourceContext = 'ability',
  turnPlayerIdOverride?: string,
  isAreaEffect?: boolean,
  modifierAmount?: number,
  operationContext?: ProtectionOperationContext,
): boolean {
  return (
    evaluateProtectionRulesForTarget(
      G,
      targetCard,
      sourceCardId,
      playerId,
      'block',
      actionType,
      destinationZone,
      sourceContext,
      turnPlayerIdOverride,
      isAreaEffect,
      modifierAmount,
      operationContext,
    ).length > 0
  );
}

/**
 * Returns protection rules currently published for a card, independent of a
 * specific attempted source or action. Consumers must present the qualifiers
 * carried by each rule; this is not a claim that every effect is blocked.
 */
export function getActiveProtectionRulesForTarget(
  G: GameState,
  targetCard: CardInstance,
  turnPlayerIdOverride?: string,
): ProtectionRule[] {
  const targetOwnerId = findCardContainer(G, targetCard.gameCardId)?.playerId ?? '0';
  const turnPlayerId = turnPlayerIdOverride ?? getResolvedTurnPlayerId(G, targetOwnerId);
  return [
    collectOwnActiveProtectionRules(G, targetCard, targetOwnerId, turnPlayerId),
    collectGrantedActiveProtectionRules(G, targetCard, turnPlayerId),
    collectFieldActiveProtectionRules(G, targetCard),
  ].flat();
}

function collectOwnActiveProtectionRules(
  G: GameState,
  targetCard: CardInstance,
  targetOwnerId: string,
  turnPlayerId: string,
): ProtectionRule[] {
  return [...ownProtectionAbilities(G, targetCard, targetOwnerId, turnPlayerId)].flatMap(
    (ability) => getAbilityRules(ability).filter((rule) => checkProtectedBy(G, rule)),
  );
}

function collectGrantedActiveProtectionRules(
  G: GameState,
  targetCard: CardInstance,
  turnPlayerId: string,
): ProtectionRule[] {
  return [...getPassiveProtectionSources(G)].flatMap(({ card, ownerId }) =>
    collectGrantedProtectionRulesForSource(G, targetCard, turnPlayerId, card, ownerId),
  );
}

function collectGrantedProtectionRulesForSource(
  G: GameState,
  targetCard: CardInstance,
  turnPlayerId: string,
  sourceCard: CardInstance,
  sourceOwnerId: string,
): ProtectionRule[] {
  const providers = liveEffectAbilities(
    G,
    sourceCard,
    { playerId: sourceOwnerId, turnPlayerId },
    {
      route: 'crossCard',
      selectAction: (action) => action.type === 'grantTargetingProtection',
    },
  );
  return [...providers].flatMap((ability) =>
    (ability.actions ?? []).flatMap((action) =>
      action.type === 'grantTargetingProtection'
        ? collectGrantedProtectionRulesForAction(G, targetCard, sourceCard, sourceOwnerId, action)
        : [],
    ),
  );
}

function collectGrantedProtectionRulesForAction(
  G: GameState,
  targetCard: CardInstance,
  sourceCard: CardInstance,
  sourceOwnerId: string,
  action: ProtectionTargetAction,
): ProtectionRule[] {
  if (!passiveProtectionActionTargetsCard(G, sourceCard, sourceOwnerId, targetCard, action)) {
    return [];
  }
  return getGrantProtectionRules(action).filter((rule) => checkProtectedBy(G, rule));
}

function matchesProtectionFieldEffect(
  G: GameState,
  targetCard: CardInstance,
  effect: TargetingProtectionFieldEffect,
): boolean {
  if (effect.scope !== 'playerField') {
    return matchesRestrictions(
      projectResolvedCardAttributes(G, targetCard),
      effect.targetRestrictions,
    );
  }

  const location = findCardContainer(G, targetCard.gameCardId);
  if (
    !location ||
    !actionCanReachTargetOwner(
      'all',
      effect.targetRestrictions.targetField,
      effect.playerId,
      location.playerId,
    ) ||
    (location.zone !== 'frontLine' && location.zone !== 'energyLine') ||
    (effect.targetRestrictions.zones && !effect.targetRestrictions.zones.includes(location.zone))
  ) {
    return false;
  }

  return checkCardMatch(targetCard, effect.targetRestrictions, {
    G,
    playerId: effect.playerId,
    sourceCardId: effect.sourceCardId,
    zone: location.zone,
  });
}

function collectFieldActiveProtectionRules(
  G: GameState,
  targetCard: CardInstance,
): ProtectionRule[] {
  return [...protectionEffectsForTarget(G, targetCard)].flatMap((effect) =>
    (effect.protection || []).filter((rule) => checkProtectedBy(G, rule)),
  );
}

function* protectionEffectsForTarget(G: GameState, targetCard: CardInstance) {
  for (const effect of G.fieldEffects) {
    if (
      effect.type === 'targetingProtection' &&
      matchesProtectionFieldEffect(G, targetCard, effect)
    ) {
      yield effect;
    }
  }
}

function evaluateRulesList(
  G: GameState,
  targetCard: CardInstance,
  sourceCard: CardInstance | null,
  sourceCardId: string | undefined,
  playerId: string,
  targetOwnerId: string,
  turnPlayerId: string,
  rules: ProtectionRule[],
  mode: 'block' | 'tax',
  actionType?: string,
  destinationZone?: string,
  sourceContext: ProtectionSourceContext = 'ability',
  isAreaEffect?: boolean,
  operationContext?: ProtectionOperationContext,
): ProtectionRule[] {
  const matched: ProtectionRule[] = [];
  for (const rule of rules) {
    const ruleMode = rule.enforcement?.mode || 'block';
    if (
      ruleMode === mode &&
      checkProtectionRule(
        G,
        targetCard,
        sourceCard,
        sourceCardId,
        playerId,
        targetOwnerId,
        turnPlayerId,
        rule,
        actionType,
        destinationZone,
        sourceContext,
        isAreaEffect,
        operationContext,
      )
    ) {
      matched.push(rule);
    }
  }
  return matched;
}

function getAbilityRules(
  ability: NonNullable<CardDefinition['abilities']>[number],
): ProtectionRule[] {
  return ability.protection || [];
}

function ownProtectionAbilities(
  G: GameState,
  targetCard: CardInstance,
  targetOwnerId: string,
  turnPlayerId: string,
) {
  return liveEffectAbilities(
    G,
    targetCard,
    { playerId: targetOwnerId, turnPlayerId },
    {
      route: 'crossCard',
      additionalTiming: 'activateMain',
      selectAbility: (ability) => getAbilityRules(ability).length > 0,
    },
  );
}

function evaluateOwnAbilities(
  G: GameState,
  targetCard: CardInstance,
  sourceCard: CardInstance | null,
  sourceCardId: string | undefined,
  playerId: string,
  targetOwnerId: string,
  turnPlayerId: string,
  mode: 'block' | 'tax',
  actionType?: string,
  destinationZone?: string,
  sourceContext?: ProtectionSourceContext,
  isAreaEffect?: boolean,
  operationContext?: ProtectionOperationContext,
): ProtectionRule[] {
  const matchedRules: ProtectionRule[] = [];
  for (const ability of ownProtectionAbilities(G, targetCard, targetOwnerId, turnPlayerId)) {
    matchedRules.push(
      ...evaluateRulesList(
        G,
        targetCard,
        sourceCard,
        sourceCardId,
        playerId,
        targetOwnerId,
        turnPlayerId,
        getAbilityRules(ability),
        mode,
        actionType,
        destinationZone,
        sourceContext,
        isAreaEffect,
        operationContext,
      ),
    );
  }
  return matchedRules;
}

function evaluatePassiveAbilityActions(
  context: PassiveProtectionContext,
  ability: NonNullable<CardDefinition['abilities']>[number],
): ProtectionRule[] {
  return (ability.actions ?? []).flatMap((action) =>
    action.type === 'grantTargetingProtection'
      ? evaluatePassiveProtectionGrant(context, action)
      : [],
  );
}

type PassiveProtectionContext = {
  G: GameState;
  targetCard: CardInstance;
  sourceCard: CardInstance | null;
  sourceCardId: string | undefined;
  playerId: string;
  targetOwnerId: string;
  turnPlayerId: string;
  passiveCard: CardInstance;
  passiveOwnerId: string;
  mode: 'block' | 'tax';
  actionType?: string;
  destinationZone?: string;
  sourceContext?: ProtectionSourceContext;
  isAreaEffect?: boolean;
  operationContext?: ProtectionOperationContext;
};

function evaluatePassiveProtectionGrant(
  context: PassiveProtectionContext,
  action: ProtectionTargetAction,
): ProtectionRule[] {
  const { G, passiveCard, passiveOwnerId, targetCard, turnPlayerId } = context;
  const rules = getCandidateProtectionRules(
    G,
    context.sourceCard,
    context.sourceCardId,
    action,
    context.mode,
    context.actionType,
    context.destinationZone,
    context.sourceContext,
    context.isAreaEffect,
    context.operationContext,
  );
  if (
    rules.length === 0 ||
    !passiveProtectionActionCanApply(
      G,
      action,
      passiveCard,
      passiveOwnerId,
      targetCard,
      turnPlayerId,
    )
  ) {
    return [];
  }
  return evaluateRulesList(
    G,
    targetCard,
    context.sourceCard,
    context.sourceCardId,
    context.playerId,
    context.targetOwnerId,
    turnPlayerId,
    rules,
    context.mode,
    context.actionType,
    context.destinationZone,
    context.sourceContext,
    context.isAreaEffect,
    context.operationContext,
  );
}

function ruleCanApplyWithoutCondition(
  G: GameState,
  sourceCard: CardInstance | null,
  sourceCardId: string | undefined,
  rule: ProtectionRule,
  mode: 'block' | 'tax',
  actionType?: string,
  destinationZone?: string,
  sourceContext?: ProtectionSourceContext,
  isAreaEffect?: boolean,
  operationContext?: ProtectionOperationContext,
): boolean {
  const ruleMode = rule.enforcement?.mode || 'block';
  if (ruleMode !== mode) return false;
  if (!matchesAction(rule, actionType, isAreaEffect, operationContext, sourceContext)) return false;
  if (rule.destinationZone && rule.destinationZone !== destinationZone) return false;
  return checkSourceCategory(G, sourceCard, sourceCardId, rule, sourceContext);
}

function evaluatePassiveAbilities(
  G: GameState,
  targetCard: CardInstance,
  sourceCard: CardInstance | null,
  sourceCardId: string | undefined,
  playerId: string,
  targetOwnerId: string,
  turnPlayerId: string,
  mode: 'block' | 'tax',
  actionType?: string,
  destinationZone?: string,
  sourceContext?: ProtectionSourceContext,
  isAreaEffect?: boolean,
  operationContext?: ProtectionOperationContext,
): ProtectionRule[] {
  const matchedRules: ProtectionRule[] = [];
  for (const { card, ownerId } of getPassiveProtectionSources(G)) {
    matchedRules.push(
      ...evaluatePassiveProtectionSource({
        G,
        targetCard,
        sourceCard,
        sourceCardId,
        playerId,
        targetOwnerId,
        turnPlayerId,
        passiveCard: card,
        passiveOwnerId: ownerId,
        mode,
        actionType,
        destinationZone,
        sourceContext,
        isAreaEffect,
        operationContext,
      }),
    );
  }
  return matchedRules;
}

function evaluatePassiveProtectionSource(context: PassiveProtectionContext): ProtectionRule[] {
  const { G, passiveCard, passiveOwnerId, turnPlayerId } = context;
  const matchedRules: ProtectionRule[] = [];
  const providers = liveEffectAbilities(
    G,
    passiveCard,
    { playerId: passiveOwnerId, turnPlayerId },
    {
      route: 'crossCard',
      selectAbility: (ability) => passiveAbilityCanApplyProtection(context, ability),
    },
  );
  for (const ability of providers) {
    matchedRules.push(...evaluatePassiveAbilityActions(context, ability));
  }
  return matchedRules;
}

function passiveAbilityCanApplyProtection(
  context: PassiveProtectionContext,
  ability: NonNullable<CardDefinition['abilities']>[number],
): boolean {
  return (ability.actions || []).some((action) => {
    if (action.type !== 'grantTargetingProtection') return false;

    return getGrantProtectionRules(action).some((rule) =>
      ruleCanApplyWithoutCondition(
        context.G,
        context.sourceCard,
        context.sourceCardId,
        rule,
        context.mode,
        context.actionType,
        context.destinationZone,
        context.sourceContext,
        context.isAreaEffect,
        context.operationContext,
      ),
    );
  });
}

function evaluateFieldEffects(
  G: GameState,
  targetCard: CardInstance,
  sourceCard: CardInstance | null,
  sourceCardId: string | undefined,
  playerId: string,
  turnPlayerId: string,
  mode: 'block' | 'tax',
  actionType?: string,
  destinationZone?: string,
  sourceContext?: ProtectionSourceContext,
  isAreaEffect?: boolean,
  operationContext?: ProtectionOperationContext,
): ProtectionRule[] {
  const matchedRules: ProtectionRule[] = [];
  for (const effect of protectionEffectsForTarget(G, targetCard)) {
    const rules = effect.protection || [];
    matchedRules.push(
      ...evaluateRulesList(
        G,
        targetCard,
        sourceCard,
        sourceCardId,
        playerId,
        effect.playerId,
        turnPlayerId,
        rules,
        mode,
        actionType,
        destinationZone,
        sourceContext,
        isAreaEffect,
        operationContext,
      ),
    );
  }
  return matchedRules;
}

/**
 * Evaluates all protection rules (passive, granted, and field effects) on a target card
 * and returns the rules that match the current source and action under the specified mode ('block' or 'tax').
 */
function getProtectionEvaluationContext(
  G: GameState,
  targetCard: CardInstance,
  sourceCardId: string | undefined,
  playerId: string,
  turnPlayerIdOverride?: string,
) {
  const sourceCard = sourceCardId ? findCardById(G, sourceCardId) : null;
  const turnPlayerId = turnPlayerIdOverride ?? getResolvedTurnPlayerId(G, playerId);
  const container = findCardContainer(G, targetCard.gameCardId);
  const targetOwnerId = container?.playerId || '0';
  return { sourceCard, turnPlayerId, targetOwnerId };
}

type ProtectionEvaluationContext = {
  G: GameState;
  targetCard: CardInstance;
  sourceCard: CardInstance | null;
  sourceCardId: string | undefined;
  playerId: string;
  targetOwnerId: string;
  turnPlayerId: string;
  mode: 'block' | 'tax';
  actionType?: string;
  destinationZone?: string;
  sourceContext: ProtectionSourceContext;
  isAreaEffect?: boolean;
  operationContext?: ProtectionOperationContext;
};

function evaluateProtectionRuleGroups({
  G,
  targetCard,
  sourceCard,
  sourceCardId,
  playerId,
  targetOwnerId,
  turnPlayerId,
  mode,
  actionType,
  destinationZone,
  sourceContext,
  isAreaEffect,
  operationContext,
}: ProtectionEvaluationContext): ProtectionRule[] {
  // prettier-ignore
  const ownRules = evaluateOwnAbilities(G, targetCard, sourceCard, sourceCardId, playerId, targetOwnerId, turnPlayerId, mode, actionType, destinationZone, sourceContext, isAreaEffect, operationContext);
  // prettier-ignore
  const passiveRules = evaluatePassiveAbilities(G, targetCard, sourceCard, sourceCardId, playerId, targetOwnerId, turnPlayerId, mode, actionType, destinationZone, sourceContext, isAreaEffect, operationContext);
  // prettier-ignore
  const fieldRules = evaluateFieldEffects(G, targetCard, sourceCard, sourceCardId, playerId, turnPlayerId, mode, actionType, destinationZone, sourceContext, isAreaEffect, operationContext);

  return [...ownRules, ...passiveRules, ...fieldRules];
}

export function evaluateProtectionRulesForTarget(
  G: GameState,
  targetCard: CardInstance,
  sourceCardId: string | undefined,
  playerId: string,
  mode: 'block' | 'tax',
  actionType?: string,
  destinationZone?: string,
  sourceContext: ProtectionSourceContext = 'ability',
  turnPlayerIdOverride?: string,
  isAreaEffect?: boolean,
  modifierAmount?: number,
  operationContext?: ProtectionOperationContext,
): ProtectionRule[] {
  const { sourceCard, turnPlayerId, targetOwnerId } = getProtectionEvaluationContext(
    G,
    targetCard,
    sourceCardId,
    playerId,
    turnPlayerIdOverride,
  );
  const matched = evaluateProtectionRuleGroups({
    G,
    targetCard,
    sourceCard,
    sourceCardId,
    playerId,
    targetOwnerId,
    turnPlayerId,
    mode,
    actionType,
    destinationZone,
    sourceContext,
    isAreaEffect,
    operationContext,
  });
  const playZone = matched.some((rule) => rule.sourcePlayZones)
    ? getProtectionSourcePlayZone(G, sourceCardId, operationContext)
    : undefined;
  return matched.filter((rule) => matchesResolvedSourceQualifiers(rule, playZone, modifierAmount));
}

function getProtectionSourcePlayZone(
  G: GameState,
  sourceCardId: string | undefined,
  operationContext?: ProtectionOperationContext,
): string | undefined {
  if (operationContext?.sourcePlayZone) return operationContext.sourcePlayZone;
  const active = G.activeResolution;
  if (sourceCardId && active?.sourceCardId === sourceCardId)
    return getRecordedPlaySourceZone(G, sourceCardId, active.context?.playedCardOccurrence);
}

function matchesResolvedSourceQualifiers(
  rule: ProtectionRule,
  playZone?: string,
  modifierAmount?: number,
): boolean {
  if (rule.sourcePlayZones && !rule.sourcePlayZones.some((allowed) => allowed === playZone))
    return false;
  return (
    !rule.modifierSign ||
    (rule.modifierSign === 'negative' && modifierAmount !== undefined && modifierAmount < 0)
  );
}

function getResolvedTurnPlayerId(G: GameState, fallbackPlayerId: string): string {
  return (
    G.activeResolution?.turnPlayerId ??
    G.combatState?.attackerId ??
    G.turnPlayerId ??
    G.playerId ??
    G.activeResolution?.playerId ??
    fallbackPlayerId
  );
}

function checkSourceRestrictions(
  G: GameState,
  source: CardInstance | null,
  sourceId: string | undefined,
  playerId: string,
  rule: ProtectionRule,
): boolean {
  if (!rule.sourceRestrictions) return true;
  return (
    !!source &&
    checkCardMatch(source, rule.sourceRestrictions, { G, playerId, sourceCardId: sourceId })
  );
}

function checkProtectedBy(G: GameState, rule: ProtectionRule): boolean {
  if (!rule.protectedBy) return true;
  const p1Field = getPlayerField(G, '0');
  const p2Field = getPlayerField(G, '1');
  const field = [
    ...p1Field.frontLine,
    ...p1Field.energyLine,
    ...p2Field.frontLine,
    ...p2Field.energyLine,
  ];
  return field.some((c) => optionalCardDefinition(c)?.name === rule.protectedBy);
}

function checkRuleConditions(
  G: GameState,
  target: CardInstance,
  sourceId: string | undefined,
  playerId: string,
  targetOwnerId: string,
  turnPlayerId: string,
  rule: ProtectionRule,
): boolean {
  if (!rule.conditions) return true;
  const evaluationSourceId =
    (rule.enforcement?.mode === 'tax' ? sourceId : target.gameCardId) || '';
  const evaluationPlayerId = rule.enforcement?.mode === 'tax' ? playerId : targetOwnerId;
  return conditionsMet(
    G,
    rule as unknown as Parameters<typeof conditionsMet>[1],
    evaluationSourceId,
    evaluationPlayerId,
    { playerId: evaluationPlayerId, turnPlayerId },
  );
}

function checkProtectionRule(
  G: GameState,
  target: CardInstance,
  source: CardInstance | null,
  sourceId: string | undefined,
  playerId: string,
  targetOwnerId: string,
  turnPlayerId: string,
  rule: ProtectionRule,
  actionType?: string,
  destinationZone?: string,
  sourceContext?: ProtectionSourceContext,
  isAreaEffect?: boolean,
  operationContext?: ProtectionOperationContext,
): boolean {
  if (!matchesAction(rule, actionType, isAreaEffect, operationContext, sourceContext)) {
    return false;
  }

  if (rule.destinationZone && rule.destinationZone !== destinationZone) {
    return false;
  }

  if (!checkSourceOwner(G, target, sourceId, playerId, rule)) {
    return false;
  }

  if (!checkSourceCategory(G, source, sourceId, rule, sourceContext)) {
    return false;
  }

  if (!checkSourceRestrictions(G, source, sourceId, playerId, rule)) {
    return false;
  }

  if (!checkProtectedBy(G, rule)) {
    return false;
  }

  if (!checkRuleConditions(G, target, sourceId, playerId, targetOwnerId, turnPlayerId, rule)) {
    return false;
  }

  return true;
}

function matchesAction(
  rule: ProtectionRule,
  actionType?: string,
  isAreaEffect?: boolean,
  operationContext?: ProtectionOperationContext,
  sourceContext: ProtectionSourceContext = 'ability',
): boolean {
  if (!matchesTargetState(rule, actionType, operationContext)) return false;
  const actions = rule.actions || ['choose'];
  if (sourceContext === 'cost') return matchesCostAction(actions, actionType);
  return matchesUnqualifiedAction(actions, actionType, isAreaEffect);
}

function matchesUnqualifiedAction(
  actions: ProtectedAction[],
  actionType: string | undefined,
  isAreaEffect: boolean | undefined,
): boolean {
  if (actions.includes('all')) return true;
  if (isAreaEffect) return !!actionType && actions.includes(actionType as ProtectedAction);
  if (!actionType) return actions.includes('choose');
  return (
    actions.includes(actionType as ProtectedAction) ||
    (actionType !== 'snipe' && actions.includes('choose'))
  );
}

function matchesTargetState(
  rule: ProtectionRule,
  actionType: string | undefined,
  operationContext: ProtectionOperationContext | undefined,
): boolean {
  if (rule.targetState === undefined) return true;
  if (actionType !== 'switchState' || !operationContext || !('effectiveState' in operationContext))
    return false;
  const { effectiveState } = operationContext;
  return (
    effectiveState === 'resting' ||
    effectiveState === 'freeze' ||
    (typeof effectiveState === 'number' && effectiveState > 0)
  );
}

function matchesCostAction(actions: ProtectedAction[], actionType: string | undefined): boolean {
  return (
    actions.includes('all') || (!!actionType && actions.includes(actionType as ProtectedAction))
  );
}

function checkSourceOwner(
  G: GameState,
  target: CardInstance,
  sourceId: string | undefined,
  playerId: string,
  rule: ProtectionRule,
): boolean {
  const targetOwnerId = findCardContainer(G, target.gameCardId)?.playerId || '0';
  const sourceOwnerSetting = rule.sourceOwner || 'opponent';

  const actualSourceOwnerId = sourceId
    ? findCardContainer(G, sourceId)?.playerId || playerId
    : playerId;

  if (sourceOwnerSetting === 'any') return true;
  if (sourceOwnerSetting === 'opponent') return actualSourceOwnerId !== targetOwnerId;
  return actualSourceOwnerId === targetOwnerId;
}

function checkTriggerTypeMatch(G: GameState, rule: ProtectionRule): boolean {
  if (!rule.triggerTypes || rule.triggerTypes.length === 0) return true;
  const activeTriggerType = G.activeResolution?.ability?.triggerType;
  return !!activeTriggerType && rule.triggerTypes.includes(activeTriggerType);
}

function checkSourceMatchesTypeOrTrigger(
  G: GameState,
  source: CardInstance,
  timing: AbilityTiming | undefined,
  rule: ProtectionRule,
  sources: ProtectionSource[],
): boolean {
  const matchesType =
    (sources.includes('character') && resolveCardDefinition(source).type === 'character') ||
    (sources.includes('event') && resolveCardDefinition(source).type === 'event');

  const matchesTrigger = sources.includes('trigger') && timing === 'onTrigger';
  if (matchesTrigger && !checkTriggerTypeMatch(G, rule)) {
    return false;
  }

  return matchesType || matchesTrigger;
}

function checkSourceCategory(
  G: GameState,
  source: CardInstance | null,
  sourceId: string | undefined,
  rule: ProtectionRule,
  sourceContext: ProtectionSourceContext = 'ability',
): boolean {
  const timing = getCurrentSourceTiming(G, sourceId);
  if (timing && rule.excludedSourceTimings?.includes(timing)) {
    return false;
  }

  if (sourceContext === 'battle') {
    return !rule.sources;
  }

  const sources = rule.sources || ['ability'];

  if (sources.includes('ability')) {
    return true;
  }

  if (!source) {
    return false;
  }

  return checkSourceMatchesTypeOrTrigger(G, source, timing, rule, sources);
}

function getCurrentSourceTiming(
  G: GameState,
  sourceId: string | undefined,
): AbilityTiming | undefined {
  if (sourceId && G.activeResolution?.sourceCardId === sourceId) {
    return G.activeResolution.ability?.timing;
  }
  return G.activeResolution?.ability?.timing;
}

/**
 * Checks if a target owner is reachable by an action's target configuration.
 * Exposing this as a local helper to avoid nesting and complexity issues.
 */
function actionCanReachTargetOwner(
  target: string | undefined,
  targetField: 'self' | 'opponent' | 'any' | undefined,
  sourceOwnerId: string,
  targetOwnerId: string,
): boolean {
  if (targetField === 'any') return true;
  if (targetField === 'self') return sourceOwnerId === targetOwnerId;
  if (targetField === 'opponent') return sourceOwnerId !== targetOwnerId;
  if (
    target === 'opponentChoice' ||
    target === 'opponentDecision' ||
    target === 'opponentFrontLine' ||
    target === 'opponentEnergyLine' ||
    target === 'opponentAll'
  ) {
    return sourceOwnerId !== targetOwnerId;
  }

  return sourceOwnerId === targetOwnerId;
}

function* getPassiveProtectionSources(G: GameState) {
  for (const zone of PASSIVE_SCAN_ZONES) {
    for (const card of fieldEffectCards(G.playerField, [zone])) {
      yield { card, ownerId: '0' };
    }
    for (const card of fieldEffectCards(G.playerTwoField, [zone])) {
      yield { card, ownerId: '1' };
    }
  }
}

function passiveProtectionActionTargetsCard(
  G: GameState,
  sourceCard: CardInstance,
  sourceOwnerId: string,
  targetCard: CardInstance,
  action: ProtectionTargetAction,
): boolean {
  if (action.scope === 'playerField') return false;
  if (action.target === 'self') {
    return targetCard.gameCardId === sourceCard.gameCardId;
  }

  const targetContainer = findCardContainer(G, targetCard.gameCardId);
  const targetOwnerId = targetContainer?.playerId ?? '0';
  if (
    !actionCanReachTargetOwner(
      action.target,
      action.restrictions?.targetField,
      sourceOwnerId,
      targetOwnerId,
    )
  ) {
    return false;
  }

  const restrictions = getEffectiveRestrictions(
    G,
    action as never,
    sourceCard.gameCardId,
    sourceOwnerId,
  );
  if (restrictions.zones && !restrictions.zones.some((zone) => zone === targetContainer?.zone)) {
    return false;
  }
  return matchesRestrictions(targetCard, restrictions, {
    G,
    playerId: sourceOwnerId,
    sourceCardId: sourceCard.gameCardId,
    skipProtectionCheck: true,
  });
}
