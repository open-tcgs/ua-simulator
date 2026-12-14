import type { CardInstance, FieldEffect, GameState, Keyword, KeywordEntry } from '@core-types';
import type { ResolvedKeywordGrant } from '../../../types/gameState/fieldEffects/resolvedKeywordGrant';

function combineVisibleKeywordValue(
  current: number | undefined,
  value: number,
  additive: boolean,
  keyword: Keyword,
): number {
  if (current === undefined) return value;
  if (additive) return current + value;
  if (keyword === 'impact' || keyword === 'damageX' || keyword === 'cantBeBlockedBpMax') {
    return Math.max(current, value);
  }
  return current;
}

/** Fixed damage and maximum-BP restrictions keep their strongest grant. Extra damage tracks add. */
export function mergeResolvedKeywordGrant(
  current: KeywordEntry | undefined,
  grant: ResolvedKeywordGrant,
): KeywordEntry {
  const { keyword, value, duration, playerId } = grant;
  const additive = keyword === 'impact+' || keyword === 'damage+';
  const grantedValue = additive
    ? (current?.grantedValue ?? 0) + value
    : Math.max(current?.grantedValue ?? 0, value);
  return {
    ...current,
    name: keyword,
    value: combineVisibleKeywordValue(current?.value, value, additive, keyword),
    grantedValue,
    ...(duration === 'untilStartOfNextTurn' && { duration, sourcePlayerId: playerId }),
  };
}

export function getStoredKeywordEntry(
  card: CardInstance,
  keyword: Keyword,
  G?: GameState,
): KeywordEntry | undefined {
  let entry = card.tempKeywords?.[keyword];
  for (const effect of G?.fieldEffects ?? []) {
    if (isKeywordGrantForCard(effect, card.gameCardId) && effect.keyword === keyword) {
      entry = mergeResolvedKeywordGrant(entry, effect);
    }
  }
  return entry;
}

function isKeywordGrantForCard(
  effect: FieldEffect,
  cardId: string,
): effect is ResolvedKeywordGrant {
  return effect.type === 'resolvedKeywordGrant' && effect.targetCardId === cardId;
}

/** The legacy lifetime belongs to the combined slot. The last extended grant sets its clock. */
export function getExtendedKeywordOwners(card: CardInstance, G?: GameState) {
  const owners = new Map<Keyword, string | undefined>();
  for (const [keyword, entry] of Object.entries(card.tempKeywords ?? {})) {
    if (entry?.duration === 'untilStartOfNextTurn') {
      owners.set(keyword as Keyword, entry.sourcePlayerId);
    }
  }
  for (const effect of G?.fieldEffects ?? []) {
    if (
      isKeywordGrantForCard(effect, card.gameCardId) &&
      effect.duration === 'untilStartOfNextTurn'
    ) {
      owners.set(effect.keyword, effect.playerId);
    }
  }
  return owners;
}
