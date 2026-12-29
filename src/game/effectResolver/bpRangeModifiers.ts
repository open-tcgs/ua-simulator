import { optionalCardDefinition, resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { CardAbility, CardInstance, CardRestrictions, GameState } from '@core-types';
import type { BpRangeModifierScope } from '../../types/actions/modifyBpRange';
import { resolveDynamicBp } from './queries/resolveDynamicBp';
import { findCardById } from './queries/findCardById';
import { findCardContainer } from './queries/findCardContainer';
import { fieldEffectSources, liveEffectProviders } from './queries/liveEffectProviders';
import {
  allocateOperationEffectId,
  consumeOperationEffectUses,
  getOperationFieldEffects,
  hasOperationEffectUses,
} from './operationFieldEffects';

function getHeadOfQueueAbility(
  G: GameState,
  targetActionSourceCardId?: string,
): CardAbility | undefined {
  const active = G.activeResolution;
  const head = G.pendingAbilities?.[0];
  if (!active || !head) return undefined;

  if (targetActionSourceCardId) {
    if (active.sourceCardId !== targetActionSourceCardId) return undefined;
    if (head.sourceCardId !== targetActionSourceCardId) return undefined;
  } else if (active.sourceCardId !== head.sourceCardId) {
    return undefined;
  }

  return head.ability;
}

function getResolvingAbility(
  G: GameState,
  targetActionSourceCardId?: string,
): CardAbility | undefined {
  // 1. Primary: Explicit active resolution ability matching the source card
  const active = G.activeResolution;
  if (
    active?.ability &&
    (!targetActionSourceCardId || active.sourceCardId === targetActionSourceCardId)
  ) {
    return active.ability;
  }

  // 2. Head-of-Queue: Active resolution is established for this card, but ability
  // has not yet been initialized (e.g. during shouldSkipOptional in AWAITING_OPTIONAL_CONFIRM)
  return getHeadOfQueueAbility(G, targetActionSourceCardId);
}

function matchesColorTriggerScope(G: GameState, targetActionSourceCardId?: string): boolean {
  const ability = getResolvingAbility(G, targetActionSourceCardId);
  if (!ability) return false;
  return ability.timing === 'onTrigger' && ability.triggerType === 'color';
}

function matchesTriggerScope(G: GameState, targetActionSourceCardId?: string): boolean {
  const ability = getResolvingAbility(G, targetActionSourceCardId);
  if (!ability) return false;
  return ability.timing === 'onTrigger';
}

function matchesAbilityScope(G: GameState, targetActionSourceCardId?: string): boolean {
  const ability = getResolvingAbility(G, targetActionSourceCardId);
  if (!ability) return false;
  // Active/activated abilities (e.g. onPlayed, activateMain, duringYourTurn, continuous)
  // Triggers have their own sourceKind: 'trigger' | 'colorTrigger'
  return ability.timing !== 'onTrigger';
}

function matchesSourceKind(
  G: GameState,
  sourceKind: 'colorTrigger' | 'trigger' | 'ability',
  targetActionSourceCardId?: string,
): boolean {
  if (sourceKind === 'colorTrigger') {
    return matchesColorTriggerScope(G, targetActionSourceCardId);
  }
  if (sourceKind === 'trigger') {
    return matchesTriggerScope(G, targetActionSourceCardId);
  }
  if (sourceKind === 'ability') {
    return matchesAbilityScope(G, targetActionSourceCardId);
  }
  return false;
}

function matchesBpRangeModifierScope(
  G: GameState,
  scope: BpRangeModifierScope | undefined,
  targetActionSourceCardId?: string,
): boolean {
  if (!scope) return true;

  const targetCard = targetActionSourceCardId
    ? findCardById(G, targetActionSourceCardId)
    : undefined;

  if (scope.sourceColor && (!targetCard || resolveCardDefinition(targetCard).color !== scope.sourceColor)) {
    return false;
  }

  if (scope.sourceKind && !matchesSourceKind(G, scope.sourceKind, targetActionSourceCardId)) {
    return false;
  }

  return true;
}

export function hasBpRangeRestriction(restrictions: CardRestrictions): boolean {
  return (
    restrictions.bpMax !== undefined ||
    restrictions.bpMin !== undefined ||
    restrictions.dynamicBpMax !== undefined ||
    restrictions.anyOf?.some((branch) => hasBpRangeRestriction(branch)) === true
  );
}

export function getActiveBpRangeModifiers(G: GameState, playerId: string) {
  return getOperationFieldEffects(G, 'bpRangeModifier', playerId).filter(hasOperationEffectUses);
}

export function retainInterruptedBpRangeUse(
  G: GameState,
  playerId: string,
  modifiers: ReturnType<typeof getActiveBpRangeModifiers>,
): void {
  const active = G.activeResolution;
  const actionIndex = active?.pendingMoveReplacement?.originalMove.actionIndex;
  if (!active || actionIndex === undefined || modifiers.length === 0) return;
  if (active.pendingBpRangeUse?.actionIndex === actionIndex) return;
  active.pendingBpRangeUse = {
    actionIndex,
    playerId,
    effectIds: modifiers.map((effect) => (effect.id ??= allocateOperationEffectId(G, 'bp-range'))),
  };
}

export function commitInterruptedBpRangeUse(G: GameState, actionIndex: number): void {
  const active = G.activeResolution;
  const use = active?.pendingBpRangeUse;
  if (!active || use?.actionIndex !== actionIndex) return;
  const ids = new Set(use.effectIds);
  const effects = getActiveBpRangeModifiers(G, use.playerId).filter(
    (effect) => effect.id && ids.has(effect.id),
  );
  consumeOperationEffectUses(G, effects);
  active.pendingBpRangeUse = undefined;
}

function getStackedModifierAmount(
  G: GameState,
  playerId: string,
  side?: BpRangeModifierScope['rangeTargetField'],
): number {
  return getActiveBpRangeModifiers(G, playerId).reduce(
    (total, effect) =>
      (effect.targetField ?? 'any') === (side ?? 'any') ? total + effect.amount : total,
    0,
  );
}

export function getBpRangeTargetSide(
  G: GameState,
  playerId: string,
  id: string,
): BpRangeModifierScope['rangeTargetField'] {
  const location = findCardContainer(G, id);
  if (!location || (location.zone !== 'frontLine' && location.zone !== 'energyLine')) return;
  if (optionalCardDefinition(location.container.find((card) => card?.gameCardId === id))?.type !== 'character') return;
  return location.playerId === playerId ? 'self' : 'opponent';
}

function getTurnPlayerId(G: GameState, playerId: string): string {
  return (
    G.activeResolution?.turnPlayerId ??
    G.combatState?.attackerId ??
    G.activeResolution?.playerId ??
    playerId
  );
}

function getStackedPassiveBpRangeModifierAmount(
  G: GameState,
  playerId: string,
  targetActionSourceCardId?: string,
  targetField?: BpRangeModifierScope['rangeTargetField'],
): number {
  const scope = { playerId, turnPlayerId: getTurnPlayerId(G, playerId) };
  let amount = 0;
  for (const source of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
    for (const { action } of liveEffectProviders(G, source, scope, {
      route: 'crossCard',
      selectAction: (action) => action.type === 'modifyBpRange',
      allowsOperation: (action) =>
        action.type === 'modifyBpRange' &&
        action.scope?.rangeTargetField === targetField &&
        matchesBpRangeModifierScope(G, action.scope, targetActionSourceCardId),
    })) {
      if (action.type === 'modifyBpRange') amount += action.amount;
    }
  }
  return amount;
}

function resolveEffectiveBpMax(
  G: GameState,
  restrictions: CardRestrictions,
  playerId: string,
  sourceCardId: string,
): number | undefined {
  let effectiveBpMax = restrictions.bpMax;
  if (restrictions.dynamicBpMax) {
    const dynamicBpMax = resolveDynamicBp(G, playerId, restrictions.dynamicBpMax, sourceCardId);
    effectiveBpMax =
      effectiveBpMax !== undefined ? Math.min(effectiveBpMax, dynamicBpMax) : dynamicBpMax;
  }
  return effectiveBpMax;
}

function applyBpRangeModifierToRestrictions(
  G: GameState,
  restrictions: CardRestrictions,
  amount: number,
  playerId: string,
  sourceCardId: string,
): CardRestrictions {
  const effectiveBpMax = resolveEffectiveBpMax(G, restrictions, playerId, sourceCardId);
  return {
    ...restrictions,
    ...(effectiveBpMax !== undefined ? { bpMax: effectiveBpMax + amount } : {}),
    ...(restrictions.bpMin !== undefined ? { bpMin: restrictions.bpMin + amount } : {}),
    dynamicBpMax: undefined,
    ...(restrictions.anyOf
      ? {
          anyOf: restrictions.anyOf.map((branch) =>
            hasBpRangeRestriction(branch)
              ? applyBpRangeModifierToRestrictions(G, branch, amount, playerId, sourceCardId)
              : branch,
          ),
        }
      : {}),
  };
}

export function applyBpRangeModifiers(
  G: GameState,
  restrictions: CardRestrictions,
  playerId: string,
  sourceCardId: string,
): CardRestrictions {
  if (!hasBpRangeRestriction(restrictions)) return restrictions;
  const amount =
    getStackedModifierAmount(G, playerId) +
    getStackedPassiveBpRangeModifierAmount(G, playerId, sourceCardId);
  if (amount === 0) return restrictions;

  return applyBpRangeModifierToRestrictions(G, restrictions, amount, playerId, sourceCardId);
}

/** Apply field-qualified range adjustments to this character only. */
export function applyCandidateBpRangeModifiers(
  G: GameState,
  restrictions: CardRestrictions,
  playerId: string,
  sourceCardId: string,
  candidate: CardInstance,
): CardRestrictions {
  if (resolveCardDefinition(candidate).type !== 'character' || !hasBpRangeRestriction(restrictions)) return restrictions;
  const side = getBpRangeTargetSide(G, playerId, candidate.gameCardId);
  if (!side) return restrictions;
  const amount =
    getStackedModifierAmount(G, playerId, side) +
    getStackedPassiveBpRangeModifierAmount(G, playerId, sourceCardId, side);
  return amount === 0
    ? restrictions
    : applyBpRangeModifierToRestrictions(G, restrictions, amount, playerId, sourceCardId);
}

/** Group selection receives the printed range, unlike the already adjusted single-target picker. */
export function applyGroupedBpRangeModifiers(
  G: GameState,
  restrictions: CardRestrictions,
  playerId: string,
  sourceCardId: string,
  candidate: CardInstance,
): CardRestrictions {
  const adjusted = applyBpRangeModifiers(G, restrictions, playerId, sourceCardId);
  return applyCandidateBpRangeModifiers(G, adjusted, playerId, sourceCardId, candidate);
}
