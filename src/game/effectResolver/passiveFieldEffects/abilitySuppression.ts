import {
  AbilityTiming,
  CardAbility,
  CardInstance,
  GameState,
  BattleOpponentAbilitySuppressionFieldEffect,
  RestrictionAbilitySuppressionFieldEffect,
} from '@core-types';
import { conditionsMet } from '../queries/conditions';
import {
  isPassiveAbilitySuppressed,
  isLiveFieldSourceSuppressed,
} from '../queries/isAbilitySuppressed';
import { matchesFieldEffectTarget } from '../queries/matchesFieldEffectTarget';
import { getAllAbilities, getGameCardId } from '../../selectors/cardRuntime';
import { liveFieldEffectDeclarations } from '../queries/liveEffectProviders';
import {
  AbilitySuppressionFieldEffect,
  assertFieldEffectSafeConditions,
  assertFieldEffectSafeRestrictions,
  buildBroadTargetRestrictions,
  getBattleOpponentOfSource,
  getValidSourceCard,
  isTimingActive,
  PassiveAction,
  sourceHasActiveAbility,
} from './passiveEffects.shared';

const BROAD_SUPPRESSION_TARGETS = new Set([
  'all',
  'opponentAll',
  'opponentFrontLine',
  'opponentEnergyLine',
]);
type SuppressAbilitiesPassiveAction = Extract<PassiveAction, { type: 'suppressAbilities' }>;
type DerivedSuppressionDescriptor =
  | BattleOpponentAbilitySuppressionFieldEffect
  | (RestrictionAbilitySuppressionFieldEffect & {
      sourceTiming: AbilityTiming;
      duration: 'whileSourceOnField';
    });

export function isDerivedSuppressionDescriptor(
  effect: GameState['fieldEffects'][number],
): effect is DerivedSuppressionDescriptor {
  return (
    effect.type === 'abilitySuppression' &&
    (effect.targetMode === 'battleOpponent' ||
      (effect.targetMode === 'restriction' &&
        effect.sourceTiming !== undefined &&
        effect.duration === 'whileSourceOnField'))
  );
}

/** Enumerate source-bound declarations without entering the full suppression query. */
export function* liveSuppressionDescriptors(G: GameState) {
  for (const { source, ability, action, playerId } of liveFieldEffectDeclarations(
    G,
    'suppressAbilities',
  )) {
    const effect = buildAbilitySuppressionEffect(source, ability, action, playerId);
    if (effect && isDerivedSuppressionDescriptor(effect)) yield effect;
  }
}

export function buildAbilitySuppressionEffect(
  sourceCard: CardInstance,
  ability: CardAbility,
  action: PassiveAction,
  playerId: string,
): AbilitySuppressionFieldEffect | null {
  if (action.type !== 'suppressAbilities') return null;
  assertFieldEffectSafeConditions(ability.conditions ?? []);
  assertFieldEffectSafeConditions(action.conditions ?? []);
  if (action.target === 'battleOpponent') {
    return buildBattleOpponentSuppression(sourceCard, ability, action, playerId);
  }
  if (!BROAD_SUPPRESSION_TARGETS.has(action.target ?? '')) return null;
  assertFieldEffectSafeRestrictions(action.restrictions);
  return buildBroadSuppression(sourceCard, ability, action, playerId);
}

function buildBattleOpponentSuppression(
  sourceCard: CardInstance,
  ability: CardAbility,
  action: SuppressAbilitiesPassiveAction,
  playerId: string,
): BattleOpponentAbilitySuppressionFieldEffect {
  return {
    type: 'abilitySuppression',
    targetMode: 'battleOpponent',
    target: 'battleOpponent',
    suppressedTimings: action.suppressedTimings,
    scope: action.scope,
    conditions: [...(ability.conditions ?? []), ...(action.conditions ?? [])],
    sourceCardId: getGameCardId(sourceCard),
    sourceAbilityId: ability.id,
    sourceTiming: ability.timing,
    playerId,
    duration: 'whileSourceOnField',
  };
}

function buildBroadSuppression(
  sourceCard: CardInstance,
  ability: CardAbility,
  action: SuppressAbilitiesPassiveAction,
  playerId: string,
): RestrictionAbilitySuppressionFieldEffect {
  return {
    type: 'abilitySuppression',
    targetMode: 'restriction',
    targetRestrictions: buildBroadTargetRestrictions(action),
    suppressedTimings: action.suppressedTimings,
    scope: action.scope,
    conditions: [...(ability.conditions ?? []), ...(action.conditions ?? [])],
    sourceCardId: getGameCardId(sourceCard),
    sourceAbilityId: ability.id,
    sourceTiming: ability.timing,
    playerId,
    duration:
      action.duration === 'turn' ||
      action.duration === 'attack' ||
      action.duration === 'permanent' ||
      action.duration === 'untilStartOfNextTurn'
        ? action.duration
        : 'whileSourceOnField',
  };
}

export function isSuppressedByFieldEffects(
  G: GameState,
  targetCard: CardInstance,
  timing: AbilityTiming,
  isBaseAbility: boolean,
  turnPlayerId?: string,
  mode: 'all' | 'liveField' = 'all',
): boolean {
  const hasStored = (G.fieldEffects ?? []).some((effect) => {
    if (effect.type !== 'abilitySuppression' || effect.targetMode === 'card') return false;
    if (
      mode === 'liveField' &&
      (effect.targetMode !== 'restriction' ||
        effect.duration !== 'turn' ||
        effect.sourceTiming !== undefined)
    ) {
      return false;
    }
    if (isDerivedSuppressionDescriptor(effect)) return false;
    return isAbilitySuppressionFieldEffectActive(
      G,
      effect,
      targetCard,
      timing,
      isBaseAbility,
      turnPlayerId,
    );
  });
  if (hasStored || mode === 'liveField') return hasStored;
  for (const effect of liveSuppressionDescriptors(G)) {
    if (
      isAbilitySuppressionFieldEffectActive(
        G,
        effect,
        targetCard,
        timing,
        isBaseAbility,
        turnPlayerId,
      )
    )
      return true;
  }
  return false;
}

function isAbilitySuppressionFieldEffectActive(
  G: GameState,
  effect: Exclude<AbilitySuppressionFieldEffect, { targetMode: 'card' }>,
  targetCard: CardInstance,
  timing: AbilityTiming,
  isBaseAbility: boolean,
  turnPlayerId?: string,
): boolean {
  if (effect.scope === 'base' && !isBaseAbility) return false;
  if (effect.suppressedTimings && !effect.suppressedTimings.includes(timing)) return false;
  if (effect.targetMode === 'battleOpponent') {
    return isBattleOpponentSuppressionActive(G, effect, targetCard, turnPlayerId);
  }
  return isTargetedSuppressionActive(G, effect, targetCard);
}

function isBattleOpponentSuppressionActive(
  G: GameState,
  effect: BattleOpponentAbilitySuppressionFieldEffect,
  targetCard: CardInstance,
  turnPlayerId?: string,
): boolean {
  if (!isSourceCardBattleSuppressionReady(G, effect, turnPlayerId)) return false;
  return isBattleOpponentMatching(G, effect.sourceCardId, targetCard);
}

function isSourceCardBattleSuppressionReady(
  G: GameState,
  effect: BattleOpponentAbilitySuppressionFieldEffect,
  turnPlayerId?: string,
): boolean {
  const sourceCard = getValidSourceCard(G, effect);
  if (!sourceCard) return false;
  if (!sourceHasActiveAbility(sourceCard, effect.sourceAbilityId, effect.sourceTiming, G)) {
    return false;
  }
  const sourceAbility = getAllAbilities(sourceCard, G).find((a) => a.id === effect.sourceAbilityId);
  if (!sourceAbility) return false;
  if (isPassiveAbilitySuppressed(G, sourceCard, sourceAbility)) return false;
  const activeTurnPlayer = resolveBattleTurnPlayerId(G, turnPlayerId);
  if (activeTurnPlayer && !isTimingActive(effect.sourceTiming, effect.playerId, activeTurnPlayer)) {
    return false;
  }
  return conditionsMet(
    G,
    { conditions: effect.conditions ?? [] },
    effect.sourceCardId,
    effect.playerId,
  );
}

function resolveBattleTurnPlayerId(G: GameState, turnPlayerId?: string): string | undefined {
  if (turnPlayerId) return turnPlayerId;
  if (G.combatState?.attackerId) return G.combatState.attackerId;
  return G.activeResolution?.turnPlayerId;
}

function isBattleOpponentMatching(
  G: GameState,
  sourceCardId: string,
  targetCard: CardInstance,
): boolean {
  const battleOpponent = getBattleOpponentOfSource(G, sourceCardId);
  if (!battleOpponent) return false;
  return getGameCardId(battleOpponent) === getGameCardId(targetCard);
}

function isTargetedSuppressionActive(
  G: GameState,
  effect: Extract<AbilitySuppressionFieldEffect, { targetMode?: 'restriction' | 'snapshot' }>,
  targetCard: CardInstance,
): boolean {
  if (!matchesFieldEffectTarget(G, targetCard, effect)) return false;
  if (isLiveFieldSourceSuppressed(G, effect)) return false;
  return conditionsMet(
    G,
    { conditions: effect.conditions ?? [] },
    effect.sourceCardId,
    effect.playerId,
  );
}
