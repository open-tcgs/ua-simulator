import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { matchesName } from '@engine/utils';
import { getGameCardId } from '../../../../selectors/cardRuntime';
import { hasEffectiveCardType } from '../../effectiveCardType';
import { getEffectiveCardColors } from '../../getEffectiveCardColors';
import {
  anyRequiredEnergyProfileMatches,
  hasEffectiveEnergyRestriction,
  hasRequiredEnergyRestriction,
} from '../helpers/energyProfiles';
import { logMatchFail } from '../matchLogger';
import { checkCardMatch } from '../pipeline';
import { CardMatchContext } from '../types';

export function checkIdentityRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext,
): boolean {
  if (!checkNameRestrictions(card, r, context)) return false;
  if (!checkColorRestrictions(card, r, context.G, context.playerId)) return false;

  if (r.type && resolveCardDefinition(card).type !== r.type && !context.playedTypes?.includes(r.type)) {
    const matchesEffectiveType =
      !context.skipEffectiveType &&
      !!context.G &&
      hasEffectiveCardType(context.G, card, r.type, {
        zone: context.zone,
        use: context.effectiveTypeUse,
        evaluatingSourceCardId: context.sourceCardId,
        matchesPrintedRestrictions: (targetCard, targetRestrictions, sourceCardId, ownerPlayerId) =>
          checkCardMatch(targetCard, targetRestrictions, {
            G: context.G,
            playerId: ownerPlayerId ?? context.playerId,
            sourceCardId,
            skipEffectiveType: true,
          }),
      });

    if (!matchesEffectiveType) {
      logMatchFail(card, `type mismatch (${resolveCardDefinition(card).type} !== ${r.type})`);
      return false;
    }
  }
  return true;
}

export function checkNameRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  context: { effectiveName?: string } = {},
): boolean {
  if (r.name) {
    if (Array.isArray(r.name)) {
      if (!r.name.some((n) => matchesName(resolveCardDefinition(card), n, context))) {
        logMatchFail(card, `name mismatch (${resolveCardDefinition(card).name} not in [${r.name.join(',')}])`);
        return false;
      }
    } else if (!matchesName(resolveCardDefinition(card), r.name, context)) {
      logMatchFail(card, `name mismatch (${resolveCardDefinition(card).name} !== ${r.name})`);
      return false;
    }
  }
  if (r.excludeName && matchesName(resolveCardDefinition(card), r.excludeName, context)) {
    logMatchFail(card, `excludeName (${resolveCardDefinition(card).name} is excluded)`);
    return false;
  }
  return true;
}

function matchesAlternateColor(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
): boolean {
  const effective = hasEffectiveEnergyRestriction(r);
  const energyFilter =
    hasRequiredEnergyRestriction(r) ||
    (effective && resolveCardDefinition(card).alternateRequiredEnergy?.some((profile) => profile.zones === 'all'));
  return !!energyFilter && anyRequiredEnergyProfileMatches(card, r, G, playerId);
}

export function checkColorRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
): boolean {
  if (r.color) {
    const effectiveColors = getEffectiveCardColors(card);
    const matches = Array.isArray(r.color)
      ? r.color.some((color) => effectiveColors.includes(color))
      : effectiveColors.includes(r.color);
    if (matches) {
      return true;
    }

    if (matchesAlternateColor(card, r, G, playerId)) {
      return true;
    }

    const colorsStr = Array.isArray(r.color) ? r.color.join(',') : r.color;
    logMatchFail(card, `color mismatch (${effectiveColors.join(',')} not in [${colorsStr}])`);
    return false;
  }
  return true;
}

export function checkCardIdRestriction(card: CardInstance, r: CardRestrictions): boolean {
  if (r.cardId !== undefined) {
    const ids = Array.isArray(r.cardId) ? r.cardId : [r.cardId];
    if (!ids.includes(getGameCardId(card))) {
      logMatchFail(card, `cardId mismatch (${getGameCardId(card)} not in [${ids.join(',')}])`);
      return false;
    }
  }
  return true;
}

export function checkCardNumberRestriction(card: CardInstance, r: CardRestrictions): boolean {
  if (r.cardNumber === undefined) return true;

  const patterns = Array.isArray(r.cardNumber) ? r.cardNumber : [r.cardNumber];
  const cardNumber = card.cardNumber ?? '';
  if (patterns.some((pattern) => cardNumber === pattern || cardNumber.includes(pattern))) {
    return true;
  }

  logMatchFail(card, `cardNumber mismatch (${cardNumber} not in [${patterns.join(',')}])`);
  return false;
}
