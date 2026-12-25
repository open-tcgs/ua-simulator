import type { CardInstance, CardRestrictions, CardType, Field, GameState } from '@core-types';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getPlayerField } from './getPlayerField';
import { getTurnPlayerId } from './getTurnPlayerId';
import { fieldEffectSources, isTimingActive, liveEffectProviders } from './liveEffectProviders';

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
  evaluatingSourceCardId?: string;
  scopedOnly?: boolean;
  matchesPrintedRestrictions: (
    card: CardInstance,
    restrictions: CardRestrictions,
    sourceCardId?: string,
    ownerPlayerId?: string,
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
      context,
    ) ||
    [...fieldEffectSources(G, container.playerId, EFFECTIVE_TYPE_SOURCE_ZONES)].some((sourceCard) =>
      sourceGrantsEffectiveType(
        G,
        sourceCard,
        container.playerId,
        card,
        requiredType,
        targetZone,
        context,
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
        context,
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

function matchesTargetFieldOwner(
  G: GameState,
  cardId: string,
  targetField: CardRestrictions['targetField'],
  providerPlayerId: string,
): boolean {
  if (!targetField || targetField === 'any') return true;
  const owner = findCardContainer(G, cardId)?.playerId;
  if (!owner) return false;
  return targetField === 'self' ? owner === providerPlayerId : owner !== providerPlayerId;
}

function matchesAbilitySourceScope(
  G: GameState,
  abilitySourceRestrictions: CardRestrictions | undefined,
  providerPlayerId: string,
  providerSourceCardId: string | undefined,
  context: EffectiveTypeMatchContext,
): boolean {
  if (!abilitySourceRestrictions) return !context.scopedOnly;
  if (!context.evaluatingSourceCardId) return false;
  const evaluatingSourceCard = findCardById(G, context.evaluatingSourceCardId);
  if (
    !evaluatingSourceCard ||
    !matchesTargetFieldOwner(
      G,
      evaluatingSourceCard.gameCardId,
      abilitySourceRestrictions.targetField,
      providerPlayerId,
    )
  ) {
    return false;
  }
  return context.matchesPrintedRestrictions(
    evaluatingSourceCard,
    abilitySourceRestrictions,
    providerSourceCardId,
    providerPlayerId,
  );
}

function fieldEffectGrantsEffectiveType(
  G: GameState,
  cardOwnerId: string,
  targetCard: CardInstance,
  requiredType: CardType,
  targetZone: string,
  context: EffectiveTypeMatchContext,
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
    if (
      !matchesAbilitySourceScope(
        G,
        effect.abilitySourceRestrictions,
        effect.playerId,
        effect.sourceCardId,
        context,
      )
    ) {
      return false;
    }
    return context.matchesPrintedRestrictions(
      targetCard,
      effect.restrictions,
      effect.sourceCardId,
      effect.playerId,
    );
  });
}

function sourceGrantsEffectiveType(
  G: GameState,
  sourceCard: CardInstance,
  playerId: string,
  targetCard: CardInstance,
  requiredType: CardType,
  targetZone: string,
  context: EffectiveTypeMatchContext,
  intrinsicOnly: boolean,
): boolean {
  const turnPlayerId = getTurnPlayerId(G) ?? G.turnPlayerId;
  const providers = liveEffectProviders(
    G,
    sourceCard,
    { playerId, turnPlayerId },
    {
      route: 'cardOnly',
      selectAbility: (ability) =>
        (ability.timing === 'continuous' ||
          ability.timing === 'duringYourTurn' ||
          ability.timing === 'duringOpponentsTurn') &&
        isTimingActive(ability, playerId, turnPlayerId),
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
      matchesAbilitySourceScope(
        G,
        action.abilitySourceRestrictions,
        playerId,
        sourceCardId,
        context,
      ) &&
      context.matchesPrintedRestrictions(targetCard, action.restrictions, sourceCardId, playerId)
    )
      return true;
  }
  return false;
}
