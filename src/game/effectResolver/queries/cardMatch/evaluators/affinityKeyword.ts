import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { hasAffinityOtherThan, matchesAffinity } from '@engine/utils';
import { getEffectiveMergedKeywordValue, hasEffectiveKeyword } from '../../cardKeywords';
import { logMatchFail } from '../matchLogger';

export function checkKeywordRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: { G?: GameState; playerId?: string; turnPlayerId?: string },
): boolean {
  if (!restrictions.hasEffectiveKeyword) return true;
  const keywordTurnPlayerId = context.turnPlayerId ?? context.G?.turnPlayerId;

  if (!hasEffectiveKeyword(card, restrictions.hasEffectiveKeyword, context.G, keywordTurnPlayerId)) {
    logMatchFail(card, `hasEffectiveKeyword (${restrictions.hasEffectiveKeyword} not effective)`);
    return false;
  }

  if (
    restrictions.hasEffectiveKeywordValue !== undefined &&
    getEffectiveMergedKeywordValue(
      card,
      restrictions.hasEffectiveKeyword,
      context.G,
      keywordTurnPlayerId,
    ) !== restrictions.hasEffectiveKeywordValue
  ) {
    logMatchFail(
      card,
      `hasEffectiveKeywordValue (${restrictions.hasEffectiveKeyword} !== ${restrictions.hasEffectiveKeywordValue})`,
    );
    return false;
  }

  return true;
}

export function checkAffinityRestrictions(card: CardInstance, r: CardRestrictions): boolean {
  if (r.affinity && !matchesAffinity(card.affinities, r.affinity)) {
    logMatchFail(card, `affinity mismatch (${card.affinities} !== ${r.affinity})`);
    return false;
  }
  if (r.notAffinity && matchesAffinity(card.affinities, r.notAffinity)) {
    logMatchFail(card, `notAffinity (${card.affinities} includes ${r.notAffinity})`);
    return false;
  }
  if (r.affinityOtherThan && !hasAffinityOtherThan(card.affinities, r.affinityOtherThan)) {
    logMatchFail(card, `no affinity outside (${r.affinityOtherThan})`);
    return false;
  }
  return matchesAffinityPresence(card, r.hasAnyAffinity);
}

function matchesAffinityPresence(card: CardInstance, expected: boolean | undefined): boolean {
  if (expected === undefined) return true;
  const affinities = card.affinities?.trim();
  const hasAffinity = !!affinities && affinities !== '-';
  if (expected === hasAffinity) return true;
  logMatchFail(card, `hasAnyAffinity (expected ${expected}, got ${hasAffinity})`);
  return false;
}
