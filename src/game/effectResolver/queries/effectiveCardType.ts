import type { CardInstance, CardRestrictions, CardType, Field, GameState } from '@core-types';
import { findCardContainer } from './findCardContainer';
import { getPlayerField } from './getPlayerField';
import { fieldEffectSources, liveEffectProviders } from './liveEffectProviders';

const EFFECTIVE_TYPE_SOURCE_ZONES = ['frontLine', 'energyLine'] as const;
const INTRINSIC_SOURCE_ZONES = [
  'frontLine',
  'energyLine',
  'hand',
  'deck',
  'sidelined',
  'removal',
  'life',
] as const;

type EffectiveTypeMatchContext = {
  zone?: string;
  matchesPrintedRestrictions: (
    card: CardInstance,
    restrictions: CardRestrictions,
    sourceCardId?: string,
  ) => boolean;
};

/**
 * Returns whether a card matches a type through an active continuous ability.
 * This is a query-time match only: it never changes the card's printed type or
 * the normal character/event play pipeline.
 */
export function hasEffectiveCardType(
  G: GameState,
  card: CardInstance,
  requiredType: CardType,
  context: EffectiveTypeMatchContext,
): boolean {
  const container = findCardContainer(G, card.gameCardId);
  if (!container) return false;

  const targetZone = context.zone ?? getEffectiveTypeZone(G, card.gameCardId, container.zone);
  const field = getPlayerField(G, container.playerId);

  return (
    fieldEffectGrantsEffectiveType(
      G,
      container.playerId,
      card,
      requiredType,
      targetZone,
      context.matchesPrintedRestrictions,
    ) ||
    [...fieldEffectSources(G, container.playerId, EFFECTIVE_TYPE_SOURCE_ZONES)].some((sourceCard) =>
      sourceGrantsEffectiveType(
        G,
        sourceCard,
        container.playerId,
        card,
        requiredType,
        targetZone,
        context.matchesPrintedRestrictions,
        false,
      ),
    ) ||
    (container.zone === 'deckWindow'
      ? [card, ...getCardsInAllZones(field)]
      : getCardsInAllZones(field)
    ).some((sourceCard) =>
      sourceGrantsEffectiveType(
        G,
        sourceCard,
        container.playerId,
        card,
        requiredType,
        targetZone,
        context.matchesPrintedRestrictions,
        true,
      ),
    )
  );
}

function getEffectiveTypeZone(G: GameState, cardId: string, containerZone: string): string {
  if (containerZone !== 'deckWindow') return containerZone;
  const window = Object.values(G.activeResolution?.deckWindows ?? {}).find(({ cards }) =>
    cards.some(({ gameCardId }) => gameCardId === cardId),
  );
  return window?.sourceZone ?? containerZone;
}

function getCardsInAllZones(field: Field): CardInstance[] {
  return INTRINSIC_SOURCE_ZONES.flatMap((zone) => collectCardsWithUnder(field[zone]));
}

function collectCardsWithUnder(cards: CardInstance[]): CardInstance[] {
  return cards.flatMap((card) => [card, ...collectCardsWithUnder(card.cardsUnder ?? [])]);
}

function fieldEffectGrantsEffectiveType(
  G: GameState,
  cardOwnerId: string,
  targetCard: CardInstance,
  requiredType: CardType,
  targetZone: string,
  matchesPrintedRestrictions: EffectiveTypeMatchContext['matchesPrintedRestrictions'],
): boolean {
  return G.fieldEffects.some((effect) => {
    if (effect.type !== 'effectiveCardType') return false;
    if (effect.playerId !== cardOwnerId) return false;
    if (
      effect.effectiveType !== requiredType ||
      !effect.targetZones.includes(targetZone as never)
    ) {
      return false;
    }
    return matchesPrintedRestrictions(targetCard, effect.restrictions);
  });
}

function sourceGrantsEffectiveType(
  G: GameState,
  sourceCard: CardInstance,
  playerId: string,
  targetCard: CardInstance,
  requiredType: CardType,
  targetZone: string,
  matchesPrintedRestrictions: EffectiveTypeMatchContext['matchesPrintedRestrictions'],
  intrinsicOnly: boolean,
): boolean {
  const providers = liveEffectProviders(
    G,
    sourceCard,
    { playerId },
    {
      route: 'cardOnly',
      selectAbility: (ability) => ability.timing === 'continuous',
      selectAction: (action) =>
        action.type === 'addEffectiveType' &&
        action.effectiveType === requiredType &&
        action.targetZones.includes(targetZone as never) &&
        (!intrinsicOnly || action.intrinsic === true),
    },
  );
  for (const { action, sourceCardId } of providers) {
    if (
      action.type === 'addEffectiveType' &&
      matchesPrintedRestrictions(targetCard, action.restrictions, sourceCardId)
    )
      return true;
  }
  return false;
}
