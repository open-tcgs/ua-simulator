import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { getRuleCardNames, matchesName } from '@engine/utils';
import { getGameCardId } from '../../../../selectors/cardRuntime';
import { compare } from '../../../compare';
import { findCardContainer } from '../../findCardContainer';
import { getSavedActionResult } from '../../../../actions/saveActionResult';
import { getCardZone } from '../../getCardZone';
import { getPlayerField } from '../../getPlayerField';
import { underCardVisibilityMatches } from '../../underCardVisibility';
import { logMatchFail } from '../matchLogger';
import {
  getActiveConditionalAliasNames,
  getEffectiveCardName,
} from '../../getEffectiveCardName';

export function checkFieldRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
): boolean {
  if (!r.targetField || !G || !playerId) return true;

  const result = findCardContainer(G, getGameCardId(card));
  if (!result) return true;

  const isOwnSide = result.playerId === playerId;
  if (r.targetField === 'self' && !isOwnSide) {
    logMatchFail(card, `targetField (expected self, got opponent)`);
    return false;
  }
  if (r.targetField === 'opponent' && isOwnSide) {
    logMatchFail(card, `targetField (expected opponent, got self)`);
    return false;
  }

  return true;
}

function matchesSavedLine(
  G: GameState | undefined,
  playerId: string | undefined,
  cardId: string,
  key: string,
) {
  if (!G || !playerId) return false;
  const selected = getSavedActionResult(G, key);
  if (selected.length !== 1) return false;
  const line = getCardZone(G, selected[0]!, playerId);
  return line !== null && getCardZone(G, cardId, playerId) === line;
}

export function checkSameLineRestriction(
  card: CardInstance,
  r: CardRestrictions,
  context: { G?: GameState; playerId?: string; sourceCardId?: string },
): boolean {
  const { G, playerId, sourceCardId } = context;
  if (
    r.sameLineAsSavedResult &&
    !matchesSavedLine(G, playerId, getGameCardId(card), r.sameLineAsSavedResult)
  )
    return false;
  if (r.sameLine === undefined || !G || !playerId || !sourceCardId) return true;

  const sourceZone = getCardZone(G, sourceCardId, playerId);
  const cardZone = getCardZone(G, getGameCardId(card), playerId);
  const matches =
    sourceZone !== null && cardZone !== null && (sourceZone === cardZone) === r.sameLine;
  if (!matches) {
    logMatchFail(
      card,
      `sameLine (expected ${r.sameLine}, source: ${sourceZone}, card: ${cardZone})`,
    );
  }
  return matches;
}

export function checkNotNamedOnField(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: { G?: GameState; playerId?: string; cardOwnerId?: string },
): boolean {
  if (restrictions.notNamedOnField === undefined) return true;
  if (!context.G || !context.playerId) return false;

  const field = getPlayerField(context.G, context.playerId);
  const matchesFieldName = [...field.frontLine, ...field.energyLine].some((fieldCard) => {
    const effectiveName = getEffectiveCardName(context.G!, fieldCard, context.playerId);
    const fieldAliases = getActiveConditionalAliasNames(context.G!, fieldCard, context.playerId);
    const names = resolveCardDefinition(fieldCard).treatedAsNames
      ? [...getRuleCardNames(resolveCardDefinition(fieldCard), effectiveName), ...fieldAliases]
      : [
          effectiveName,
          ...(resolveCardDefinition(fieldCard).aliases ?? []),
          ...fieldAliases,
        ];
    return matchesName(resolveCardDefinition(card), names, {
      effectiveName: getEffectiveCardName(context.G!, card, context.cardOwnerId),
      additionalNames: getActiveConditionalAliasNames(context.G!, card, context.cardOwnerId),
    });
  });
  const matches = restrictions.notNamedOnField ? !matchesFieldName : matchesFieldName;
  if (!matches) {
    logMatchFail(card, `notNamedOnField (expected ${restrictions.notNamedOnField})`);
  }
  return matches;
}

export function checkCardsUnderCount(card: CardInstance, r: CardRestrictions): boolean {
  if (!r.cardsUnderCount) return true;

  const cardsUnder = card.cardsUnder ?? [];
  const count =
    r.cardsUnderCount.visibility === undefined
      ? cardsUnder.length
      : cardsUnder.filter((underCard) =>
          underCardVisibilityMatches(underCard, r.cardsUnderCount?.visibility),
        ).length;

  if (!compare(count, r.cardsUnderCount.operator, r.cardsUnderCount.value)) {
    logMatchFail(
      card,
      `cardsUnderCount (${count} ${r.cardsUnderCount.operator} ${r.cardsUnderCount.value})`,
    );
    return false;
  }

  return true;
}

export function checkVisibilityRestriction(card: CardInstance, r: CardRestrictions): boolean {
  if (r.visibility !== undefined && card.visibility !== r.visibility) {
    logMatchFail(card, `visibility mismatch (${card.visibility} !== ${r.visibility})`);
    return false;
  }
  return true;
}
