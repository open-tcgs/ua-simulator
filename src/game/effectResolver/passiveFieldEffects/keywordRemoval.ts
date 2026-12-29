import { CardAbility, CardInstance, GameState, Keyword } from '@core-types';
import { conditionsMet } from '../queries/conditions';
import {
  isPassiveAbilitySuppressed,
  isLiveFieldSourceSuppressed,
} from '../queries/isAbilitySuppressed';
import { matchesFieldEffectTarget } from '../queries/matchesFieldEffectTarget';
import { liveFieldEffectDeclarations } from '../queries/liveEffectProviders';
import { findCardAbilityById, getGameCardId } from '../../selectors/cardRuntime';
import {
  assertFieldEffectSafeConditions,
  assertFieldEffectSafeRestrictions,
  buildBroadTargetRestrictions,
  getBattleOpponentOfSource,
  getValidSourceCard,
  isTimingActive,
  KeywordRemovalEffect,
  PassiveAction,
  sourceHasActiveAbility,
} from './passiveEffects.shared';

// Broad field-aura targets (e.g. "all characters on the opponent's
// field lose ..."). Unlike battleOpponent, these evaluate live against
// targetRestrictions at query time, so late entrants are covered and the aura
// ends when the source's conditions (e.g. zoneCheck: frontLine) stop holding.
const BROAD_KEYWORD_REMOVAL_TARGETS = new Set([
  'all',
  'opponentAll',
  'opponentFrontLine',
  'opponentEnergyLine',
]);

type RemoveKeywordPassiveAction = Extract<PassiveAction, { type: 'removeKeyword' }>;

export function isDerivedKeywordRemovalEffect(effect: KeywordRemovalEffect): boolean {
  return (
    effect.targetMode === 'battleOpponent' ||
    ('target' in effect && effect.target === 'battleOpponent') ||
    (effect.targetMode === 'restriction' &&
      effect.duration === 'permanent' &&
      effect.sourceTiming !== undefined)
  );
}

export function liveKeywordRemovalEffects(G: GameState, keyword?: Keyword): KeywordRemovalEffect[] {
  const effects: KeywordRemovalEffect[] = [];
  for (const { source, playerId, ability, action } of liveFieldEffectDeclarations(
    G,
    'removeKeyword',
  )) {
    if (action.type !== 'removeKeyword' || (keyword && action.keyword !== keyword)) continue;
    const effect = buildKeywordRemovalEffect(source, ability, action, playerId);
    if (effect && isDerivedKeywordRemovalEffect(effect)) effects.push(effect);
  }
  return effects;
}

export function hasEquivalentLiveKeywordRemoval(
  effect: KeywordRemovalEffect,
  live: readonly KeywordRemovalEffect[],
): boolean {
  return (
    isDerivedKeywordRemovalEffect(effect) &&
    live.some(
      (candidate) =>
        candidate.sourceCardId === effect.sourceCardId &&
        candidate.sourceAbilityId === effect.sourceAbilityId &&
        candidate.keyword === effect.keyword,
    )
  );
}

export function buildKeywordRemovalEffect(
  sourceCard: CardInstance,
  ability: CardAbility,
  action: PassiveAction,
  playerId: string,
): KeywordRemovalEffect | null {
  if (action.type !== 'removeKeyword') return null;
  if (typeof action.keyword !== 'string') return null;
  assertFieldEffectSafeConditions(ability.conditions ?? []);
  assertFieldEffectSafeConditions(action.conditions ?? []);
  if (action.target === 'battleOpponent') {
    return buildBattleOpponentRemoval(sourceCard, ability, action, playerId);
  }
  if (!BROAD_KEYWORD_REMOVAL_TARGETS.has(action.target ?? '')) return null;
  assertFieldEffectSafeRestrictions(action.restrictions);
  return buildBroadRemoval(sourceCard, ability, action, playerId);
}

function buildBattleOpponentRemoval(
  sourceCard: CardInstance,
  ability: CardAbility,
  action: RemoveKeywordPassiveAction,
  playerId: string,
): KeywordRemovalEffect {
  return {
    type: 'keywordRemoval',
    keyword: action.keyword as Keyword,
    count: action.count,
    targetMode: 'battleOpponent',
    target: 'battleOpponent',
    conditions: [...(ability.conditions ?? []), ...(action.conditions ?? [])],
    sourceCardId: getGameCardId(sourceCard),
    sourceAbilityId: ability.id,
    sourceTiming: ability.timing,
    playerId,
    duration: 'whileSourceOnField',
  };
}

function buildBroadRemoval(
  sourceCard: CardInstance,
  ability: CardAbility,
  action: RemoveKeywordPassiveAction,
  playerId: string,
): KeywordRemovalEffect {
  return {
    type: 'keywordRemoval',
    keyword: action.keyword as Keyword,
    count: action.count,
    targetMode: 'restriction',
    targetRestrictions: buildBroadTargetRestrictions(action),
    conditions: [...(ability.conditions ?? []), ...(action.conditions ?? [])],
    sourceCardId: getGameCardId(sourceCard),
    sourceAbilityId: ability.id,
    sourceTiming: ability.timing,
    playerId,
    duration: action.duration ?? 'permanent',
  };
}

export function getActiveKeywordRemovalAmount(
  G: GameState,
  targetCard: CardInstance,
  keyword: Keyword,
  turnPlayerId?: string,
): number {
  const live = liveKeywordRemovalEffects(G, keyword);
  let total = 0;
  for (const effect of G.fieldEffects ?? []) {
    if (effect.type === 'keywordRemoval' && !hasEquivalentLiveKeywordRemoval(effect, live)) {
      total += getActiveKeywordRemovalEffectAmount(G, effect, targetCard, keyword, turnPlayerId);
    }
  }
  for (const effect of live) {
    total += getActiveKeywordRemovalEffectAmount(G, effect, targetCard, keyword, turnPlayerId);
  }
  return total;
}

function getActiveKeywordRemovalEffectAmount(
  G: GameState,
  effect: KeywordRemovalEffect,
  targetCard: CardInstance,
  keyword: Keyword,
  turnPlayerId?: string,
): number {
  if (effect.keyword !== keyword) return 0;
  if (isTargetedKeywordRemovalEffect(effect))
    return getActiveTargetedKeywordRemovalAmount(G, effect, targetCard, turnPlayerId);
  return getActiveBattleOpponentKeywordRemovalAmount(G, effect, targetCard, turnPlayerId);
}

function getActiveTargetedKeywordRemovalAmount(
  G: GameState,
  effect: Extract<KeywordRemovalEffect, { targetMode: 'restriction' | 'snapshot' }>,
  targetCard: CardInstance,
  turnPlayerId?: string,
): number {
  if (
    isDerivedKeywordRemovalEffect(effect) &&
    effect.sourceTiming &&
    !isTimingActive(effect.sourceTiming, effect.playerId, turnPlayerId)
  ) {
    return 0;
  }
  if (!matchesFieldEffectTarget(G, targetCard, effect)) return 0;
  if (isLiveFieldSourceSuppressed(G, effect)) return 0;
  if (
    !conditionsMet(
      G,
      { conditions: effect.conditions ?? [] },
      effect.sourceCardId,
      effect.playerId,
      { turnPlayerId, playerId: effect.playerId },
    )
  )
    return 0;
  return effect.count ?? Number.POSITIVE_INFINITY;
}

function getActiveBattleOpponentKeywordRemovalAmount(
  G: GameState,
  effect: Extract<KeywordRemovalEffect, { target: 'battleOpponent' }>,
  targetCard: CardInstance,
  turnPlayerId?: string,
): number {
  if (!isBattleOpponentKeywordRemovalActive(G, effect, turnPlayerId)) return 0;
  const battleOpponent = getBattleOpponentOfSource(G, effect.sourceCardId);
  return battleOpponent && getGameCardId(battleOpponent) === getGameCardId(targetCard)
    ? (effect.count ?? Number.POSITIVE_INFINITY)
    : 0;
}

function isBattleOpponentKeywordRemovalActive(
  G: GameState,
  effect: Extract<KeywordRemovalEffect, { target: 'battleOpponent' }>,
  turnPlayerId?: string,
): boolean {
  const sourceCard = getValidSourceCard(G, effect);
  if (
    !sourceCard ||
    !sourceHasActiveAbility(sourceCard, effect.sourceAbilityId, effect.sourceTiming, G)
  )
    return false;
  const sourceAbility = findCardAbilityById(sourceCard, effect.sourceAbilityId, G);
  if (!sourceAbility || isPassiveAbilitySuppressed(G, sourceCard, sourceAbility)) return false;
  if (!isTimingActive(effect.sourceTiming, effect.playerId, turnPlayerId)) return false;
  return conditionsMet(
    G,
    { conditions: effect.conditions ?? [] },
    effect.sourceCardId,
    effect.playerId,
    { turnPlayerId, playerId: effect.playerId },
  );
}

function isTargetedKeywordRemovalEffect(
  effect: KeywordRemovalEffect,
): effect is Extract<KeywordRemovalEffect, { targetMode: 'restriction' | 'snapshot' }> {
  return effect.targetMode === 'restriction' || effect.targetMode === 'snapshot';
}
