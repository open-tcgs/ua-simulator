import { CardInstance, GameState, Keyword } from '@core-types';
import {
  getKeywordValue,
  isCardAbilitiesSuppressed,
  isCardBaseSuppressed,
} from '../../selectors/cardRuntime';
import { getActiveKeywordRemovalAmount } from '../passiveFieldEffects';
import { findCardContainer } from './findCardContainer';
import { evaluateCardPassives } from './evaluatePassiveEffects';
import { getOpponentField } from './getOpponentField';
import { getStoredKeywordEntry } from './resolvedKeywords';
import { canGrantRequestedKeyword, getLiveFieldKeywordGrants } from './liveKeywordAura';
import { getLegalSnipeTargetIds } from './snipeTargetRestrictions';

function getFirstAttackKeywordValue(G: GameState, card: CardInstance, keyword: Keyword): number {
  if ((keyword !== 'snipe' && keyword !== 'impact') || isCardAbilitiesSuppressed(card, G)) return 0;
  let value = 0;
  for (const effect of G.fieldEffects) {
    if (
      effect.type === 'firstAttackKeyword' &&
      effect.targetCardId === card.gameCardId &&
      effect.keyword === keyword
    ) {
      value = Math.max(value, effect.value);
    }
  }
  return value;
}

function getActiveFirstAttackKeywordValue(G: GameState, card: CardInstance, keyword: Keyword) {
  if (
    G.combatState.attackerCardId !== card.gameCardId ||
    G.turnHistory.attackCount[card.gameCardId] !== 1
  ) {
    return 0;
  }
  return getFirstAttackKeywordValue(G, card, keyword);
}

const NO_PASSIVE_KEYWORDS: ReturnType<typeof evaluateCardPassives>['keywords'] = [];

function resolvePassiveTurnPlayerId(G: GameState, ownerId: string, turnPlayerId?: string): string {
  return turnPlayerId ?? G.combatState?.attackerId ?? G.activeResolution?.playerId ?? ownerId;
}

function getMaxMatchingKeywordValue(
  grants: { keyword: Keyword; value: number }[],
  keyword: Keyword,
): number {
  let max = 0;
  for (const grant of grants) {
    if (grant.keyword === keyword) {
      max = Math.max(max, grant.value);
    }
  }
  return max;
}

function getLivePassiveKeywordValue(
  card: CardInstance,
  keyword: Keyword,
  G: GameState,
  turnPlayerId?: string,
): number {
  return getMaxMatchingKeywordValue(
    getLivePassiveKeywords(card, G, turnPlayerId, [keyword]),
    keyword,
  );
}

export function getLivePassiveKeywords(
  card: CardInstance,
  G: GameState,
  turnPlayerId?: string,
  requested?: readonly Keyword[],
) {
  const container = findCardContainer(G, card.gameCardId);
  if (container?.zone !== 'frontLine' && container?.zone !== 'energyLine')
    return NO_PASSIVE_KEYWORDS;
  if (!container.playerId) return NO_PASSIVE_KEYWORDS;
  const fromField = getLiveFieldKeywordGrants(G, card, container.zone, requested, turnPlayerId);
  if (isCardAbilitiesSuppressed(card, G)) return fromField;

  const activeTurnPlayerId = resolvePassiveTurnPlayerId(G, container.playerId, turnPlayerId);
  const fromSelf = evaluateCardPassives(
    G,
    card,
    container.playerId,
    activeTurnPlayerId,
    (action) => canGrantRequestedKeyword(action, requested) && action.target !== 'all',
  ).keywords;
  return fromField.length ? [...fromSelf, ...fromField] : fromSelf;
}

export function getEffectiveDamageKeywordValue(
  card: CardInstance,
  G?: GameState,
  turnPlayerId?: string,
): number {
  // Older card data can encode printed Damage (X) in the base damage field.
  const printed = isCardBaseSuppressed(card, G)
    ? 0
    : (card.keywords?.damageX?.value ?? card.damage ?? 1);
  const temporary = getStoredKeywordEntry(card, 'damageX', G)?.value ?? printed;
  const live = G ? getLivePassiveKeywordValue(card, 'damageX', G, turnPlayerId) : 0;
  return removeActiveKeywordValue(card, 'damageX', Math.max(temporary, live), G, turnPlayerId);
}

export function getEffectiveMergedKeywordValue(
  card: CardInstance,
  keyword: Keyword,
  G?: GameState,
  turnPlayerId?: string,
) {
  const printed = getEffectivePrintedKeywordValue(card, keyword, G);
  const temp = getStoredKeywordEntry(card, keyword, G)?.value ?? 0;
  const live = G ? getLivePassiveKeywordValue(card, keyword, G, turnPlayerId) : 0;
  const attack = G ? getActiveFirstAttackKeywordValue(G, card, keyword) : 0;
  const mergedValue = printed + Math.max(temp, live, attack);
  return removeActiveKeywordValue(card, keyword, mergedValue, G, turnPlayerId);
}

/**
 * Derive several keywords from one synchronous, read-only card/state snapshot.
 * Own passive grants and location are shared only inside this call. No result
 * survives a mutation, reducer step, changed turn or later query.
 */
export function getEffectiveMergedKeywordValues(
  card: CardInstance,
  keywords: readonly Keyword[],
  G?: GameState,
  turnPlayerId?: string,
): number[] {
  let grants: ReturnType<typeof getLivePassiveKeywords> | undefined;
  return keywords.map((keyword) => {
    const printed = getEffectivePrintedKeywordValue(card, keyword, G);
    const temp = getStoredKeywordEntry(card, keyword, G)?.value ?? 0;
    const live = G
      ? getMaxMatchingKeywordValue(
          (grants ??= getLivePassiveKeywords(card, G, turnPlayerId, keywords)),
          keyword,
        )
      : 0;
    const attack = G ? getActiveFirstAttackKeywordValue(G, card, keyword) : 0;
    return removeActiveKeywordValue(
      card,
      keyword,
      printed + Math.max(temp, live, attack),
      G,
      turnPlayerId,
    );
  });
}

function removeActiveKeywordValue(
  card: CardInstance,
  keyword: Keyword,
  mergedValue: number,
  G?: GameState,
  turnPlayerId?: string,
) {
  if (!G || mergedValue <= 0) return mergedValue;

  const activeTurnPlayerId =
    turnPlayerId ?? G.combatState?.attackerId ?? G.activeResolution?.playerId ?? '';
  const removedValue = getActiveKeywordRemovalAmount(G, card, keyword, activeTurnPlayerId);
  if (!Number.isFinite(removedValue)) return 0;
  return Math.max(0, mergedValue - removedValue);
}

function getEffectivePrintedKeywordValue(
  card: CardInstance,
  keyword: Keyword,
  G?: GameState,
): number {
  if (isCardBaseSuppressed(card, G)) return 0;
  return getKeywordValue(card, keyword);
}

export function hasEffectiveKeyword(
  card: CardInstance,
  keyword: Keyword,
  G?: GameState,
  turnPlayerId?: string,
) {
  if (keyword === 'impact') {
    return (
      getEffectiveMergedKeywordValue(card, 'impact', G, turnPlayerId) +
        getEffectiveMergedKeywordValue(card, 'impact+', G, turnPlayerId) >
      0
    );
  }

  return getEffectiveMergedKeywordValue(card, keyword, G, turnPlayerId) > 0;
}

/** Operations that use an already granted permission must keep their stored basis. */
export function hasStoredKeyword(card: CardInstance, keyword: Keyword, G?: GameState): boolean {
  return (
    getEffectivePrintedKeywordValue(card, keyword, G) +
      Math.max(0, getStoredKeywordEntry(card, keyword, G)?.value ?? 0) >
    0
  );
}

/** Printed and granted permission, before removals and combat-window grants. */
export function hasGrantedKeyword(
  card: CardInstance,
  keyword: Keyword,
  G: GameState,
  turnPlayerId?: string,
): boolean {
  return (
    getEffectivePrintedKeywordValue(card, keyword, G) +
      Math.max(
        getStoredKeywordEntry(card, keyword, G)?.value ?? 0,
        getLivePassiveKeywordValue(card, keyword, G, turnPlayerId),
      ) >
    0
  );
}

export function hasNullifyImpact(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectiveMergedKeywordValue(card, 'nullifyImpact', G, turnPlayerId) > 0;
}

export function hasSnipe(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectiveMergedKeywordValue(card, 'snipe', G, turnPlayerId) > 0;
}

export function canDeclareSnipe(card: CardInstance, G: GameState, playerId: string): boolean {
  if (!hasSnipe(card, G, playerId)) {
    if (G.turnHistory.attackCount[card.gameCardId]) return false;
    const value = getFirstAttackKeywordValue(G, card, 'snipe');
    if (removeActiveKeywordValue(card, 'snipe', value, G, playerId) <= 0) return false;
  }

  return (
    getLegalSnipeTargetIds(G, card, playerId, getOpponentField(G, playerId).frontLine).length > 0
  );
}

export function hasDoubleBlock(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectiveMergedKeywordValue(card, 'doubleBlock', G, turnPlayerId) > 0;
}

export function hasDoubleAttack(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectiveMergedKeywordValue(card, 'doubleAttack', G, turnPlayerId) > 0;
}

export function hasForceBlock(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectiveMergedKeywordValue(card, 'forceBlock', G, turnPlayerId) > 0;
}

export function hasMustBlockIfAble(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectiveMergedKeywordValue(card, 'mustBlockIfAble', G, turnPlayerId) > 0;
}

export function hasMustAttackIfAble(card: CardInstance, G?: GameState) {
  return hasStoredKeyword(card, 'mustAttackIfAble', G);
}

export function getCantBeBlockedBpMax(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectivePreferredKeywordValue(card, 'cantBeBlockedBpMax', G, turnPlayerId);
}

export function getCantBeBlockedBpMin(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectivePreferredKeywordValue(card, 'cantBeBlockedBpMin', G, turnPlayerId);
}

export function getCantBeBlockedEnergyMin(
  card: CardInstance,
  G?: GameState,
  turnPlayerId?: string,
) {
  return getEffectivePreferredKeywordValue(card, 'cantBeBlockedEnergyMin', G, turnPlayerId);
}

function getEffectivePreferredKeywordValue(
  card: CardInstance,
  keyword: Keyword,
  G?: GameState,
  turnPlayerId?: string,
) {
  const live = G ? getLivePassiveKeywordValue(card, keyword, G, turnPlayerId) : 0;
  return preferGrantedKeywordValue(card, keyword, live, G);
}

function preferGrantedKeywordValue(
  card: CardInstance,
  keyword: Keyword,
  live: number,
  G?: GameState,
) {
  const stored = getStoredKeywordEntry(card, keyword, G);
  if (live > 0) return Math.max(live, stored?.grantedValue ?? stored?.value ?? 0);
  if (stored) return stored.value;
  if (isCardBaseSuppressed(card, G)) return undefined;
  return card.keywords?.[keyword]?.value;
}

export function getAttackKeywordRules(card: CardInstance, G: GameState, turnPlayerId?: string) {
  const live = getLivePassiveKeywords(card, G, turnPlayerId, [
    'forceBlock',
    'cantBeBlockedBpMax',
    'cantBeBlockedBpMin',
    'cantBeBlockedEnergyMin',
  ]);
  const preferred = (keyword: Keyword) =>
    preferGrantedKeywordValue(card, keyword, getMaxMatchingKeywordValue(live, keyword), G);
  const forceBlock =
    getEffectivePrintedKeywordValue(card, 'forceBlock', G) +
    Math.max(
      getStoredKeywordEntry(card, 'forceBlock', G)?.value ?? 0,
      getMaxMatchingKeywordValue(live, 'forceBlock'),
    );
  return {
    forceBlockActive: forceBlock > 0,
    cantBeBlockedBpLessEqual: preferred('cantBeBlockedBpMax'),
    cantBeBlockedBpGreaterEqual: preferred('cantBeBlockedBpMin'),
    cantBeBlockedEnergyGreaterEqual: preferred('cantBeBlockedEnergyMin'),
  };
}

export function hasAttackFromEnergyLine(card: CardInstance, G?: GameState, turnPlayerId?: string) {
  return getEffectiveMergedKeywordValue(card, 'attackFromEnergyLine', G, turnPlayerId) > 0;
}
