import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, CardRestrictions, GameState } from '@core-types';
import { matchesName } from '@engine/utils';
import { getActiveConditionalAliasNames, getEffectiveCardName } from './getEffectiveCardName';

export function matchesRaidEventRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  G?: GameState,
): boolean {
  if (!matchesBaseName(card, restrictions.raidBaseName, G)) return false;
  if (!restrictions.fromTriggeringDeparture) return true;
  return matchesDeparture(card, restrictions.fromTriggeringDeparture, G);
}

function matchesDeparture(
  card: CardInstance,
  mode: NonNullable<CardRestrictions['fromTriggeringDeparture']>,
  G?: GameState,
): boolean {
  const context = getFieldDepartureContext(G);
  if (!context) return false;
  const previous = context.triggeringCardPreviousState;
  if (mode === 'raidBase') {
    return !!previous?.isRaided && card.gameCardId === previous.raidBaseCardId;
  }
  if (mode === 'bottom') {
    return matchesBottomCard(card, previous);
  }
  if (card.gameCardId === context.triggeringCardId) return true;
  return containsDepartedCard(previous?.cardsUnder ?? [], card.gameCardId);
}

function getFieldDepartureContext(G?: GameState) {
  const context = G?.activeResolution?.context;
  return context?.triggeringCardId && isFieldDeparture(context.previousZone) ? context : undefined;
}

function matchesBaseName(card: CardInstance, name?: string, G?: GameState): boolean {
  if (!name) return true;
  if (!card.isRaided) return false;
  const base = card.cardsUnder?.find((under) => under.gameCardId === card.raidedCard);
  if (!base) return false;
  return matchesName(resolveCardDefinition(base), name, {
    effectiveName: G ? getEffectiveCardName(G, base) : undefined,
    additionalNames: G ? getActiveConditionalAliasNames(G, base) : undefined,
  });
}

function containsDepartedCard(cards: CardInstance[], cardId: string): boolean {
  return cards.some(
    (card) => card.gameCardId === cardId || containsDepartedCard(card.cardsUnder ?? [], cardId),
  );
}

function matchesBottomCard(card: CardInstance, previous?: Partial<CardInstance>): boolean {
  if (!previous?.isRaided) return false;
  let bottom = previous.cardsUnder?.at(-1);
  while (bottom?.cardsUnder?.length) bottom = bottom.cardsUnder.at(-1);
  return !!bottom && card.gameCardId === bottom.gameCardId;
}

function isFieldDeparture(zone?: string): boolean {
  return zone === 'frontLine' || zone === 'energyLine';
}
