import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { getGameCardId } from '../../../../selectors/cardRuntime';
import { findCardById } from '../../findCardById';
import { findCardContainer } from '../../findCardContainer';
import { matchesRaidEventRestrictions } from '../../raidEventRestrictions';
import { logMatchFail } from '../matchLogger';
import { checkCardMatch } from '../pipeline';
import { checkRaidSource } from './raidMechanics';

export { matchesRaidEventRestrictions };

export function checkSourceRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  sourceCardId?: string,
  G?: GameState,
  playerId?: string,
): boolean {
  if (!checkSourceIdentity(card, r, sourceCardId)) return false;
  if (!checkSourceType(r, sourceCardId, G)) return false;
  if (!checkRaidSource(card, r, sourceCardId, G, playerId)) return false;
  return true;
}

export function checkSourceIdentity(
  card: CardInstance,
  r: CardRestrictions,
  sourceCardId?: string,
): boolean {
  if (r.excludeSource && sourceCardId && getGameCardId(card) === sourceCardId) {
    logMatchFail(card, `excludeSource (is source card)`);
    return false;
  }
  if (r.isSource !== undefined) {
    const isSourceCard = Boolean(sourceCardId && getGameCardId(card) === sourceCardId);
    if (r.isSource !== isSourceCard) {
      logMatchFail(card, `isSource (expected ${r.isSource}, got ${isSourceCard})`);
      return false;
    }
  }
  return true;
}

export function checkSourceType(
  r: CardRestrictions,
  sourceCardId?: string,
  G?: GameState,
): boolean {
  if (r.sourceType && G && sourceCardId) {
    const sourceCard = findCardById(G, sourceCardId);
    if (sourceCard && resolveCardDefinition(sourceCard).type !== r.sourceType) {
      return false;
    }
  }
  return true;
}

export function checkAnyOf(
  card: CardInstance,
  r: CardRestrictions,
  context: {
    G?: GameState;
    chosenTargets?: string[];
    sourceCardId?: string;
    playerId?: string;
    raidAdmission?: (raidCard: CardInstance, targetZone: 'frontLine' | 'energyLine') => boolean;
  },
): boolean {
  if (!r.anyOf || r.anyOf.length === 0) return true;
  if (!r.anyOf.some((entry) => matchesAnyOfEntry(card, entry, context))) {
    logMatchFail(card, 'anyOf (no entry matched)');
    return false;
  }
  return true;
}

export function matchesAnyOfEntry(
  card: CardInstance,
  entry: NonNullable<CardRestrictions['anyOf']>[number],
  context: {
    G?: GameState;
    chosenTargets?: string[];
    sourceCardId?: string;
    playerId?: string;
    raidAdmission?: (raidCard: CardInstance, targetZone: 'frontLine' | 'energyLine') => boolean;
  },
): boolean {
  if (entry.zones?.length && context.G) {
    const location = findCardContainer(context.G, getGameCardId(card));
    if (!location || !entry.zones.some((zone) => zone === location.zone)) return false;
  }
  return checkCardMatch(card, entry, context);
}
