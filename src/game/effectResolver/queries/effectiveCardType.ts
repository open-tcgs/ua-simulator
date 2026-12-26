import type { EffectiveTypeUse } from '../../../types/actions/effectiveTypeChoice';
import type { CardInstance, CardRestrictions, CardType, Field, GameState } from '@core-types';
import { conditionsMet } from './conditions';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getPlayerField } from './getPlayerField';
import { getTurnPlayerId } from './getTurnPlayerId';
import { fieldEffectSources, isTimingActive, liveEffectAbilities } from './liveEffectProviders';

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

export type EffectiveTypeMatchContext = {
  zone?: string;
  evaluatingSourceCardId?: string;
  use?: EffectiveTypeUse;
  scopedOnly?: boolean;
  matchesPrintedRestrictions: (
    card: CardInstance,
    restrictions: CardRestrictions,
    sourceCardId?: string,
    ownerPlayerId?: string,
  ) => boolean;
};

const activeEffectiveTypeQueries = new Set<string>();

function evaluateEffectiveCardType(
  G: GameState,
  card: CardInstance,
  requiredType: CardType,
  ownerId: string,
  containerZone: string,
  targetZone: string,
  context: EffectiveTypeMatchContext,
): boolean {
  const field = getPlayerField(G, ownerId);
  if (fieldEffectGrantsEffectiveType(G, ownerId, card, requiredType, targetZone, context)) {
    return true;
  }
  const fieldSources = [...fieldEffectSources(G, ownerId, EFFECTIVE_TYPE_SOURCE_ZONES)];
  if (
    fieldSources.some((src) =>
      sourceGrantsEffectiveType(G, src, ownerId, card, requiredType, targetZone, context, false),
    )
  ) {
    return true;
  }
  const intrinsicSources =
    containerZone === 'deckWindow'
      ? [card, ...getCardsInAllZones(field)]
      : getCardsInAllZones(field);
  return intrinsicSources.some((src) =>
    sourceGrantsEffectiveType(G, src, ownerId, card, requiredType, targetZone, context, true),
  );
}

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
  const queryKey = `${card.gameCardId}:${requiredType}:${targetZone}:${context.evaluatingSourceCardId ?? ''}:${context.use ?? ''}:${context.scopedOnly ? '1' : '0'}`;
  if (activeEffectiveTypeQueries.has(queryKey)) return false;
  activeEffectiveTypeQueries.add(queryKey);

  try {
    return evaluateEffectiveCardType(
      G,
      card,
      requiredType,
      container.playerId,
      container.zone,
      targetZone,
      context,
    );
  } finally {
    activeEffectiveTypeQueries.delete(queryKey);
  }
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

function matchesSourceOwner(
  ownerId: string,
  targetField: CardRestrictions['targetField'],
  providerPlayerId: string,
): boolean {
  if (targetField === 'self') return ownerId === providerPlayerId;
  if (targetField === 'opponent') return ownerId !== providerPlayerId;
  return true;
}

function matchesSourceContainer(
  G: GameState,
  cardId: string,
  restrictions: CardRestrictions,
  providerPlayerId: string,
): boolean {
  const zones = restrictions.zones;
  const checkOwner = restrictions.targetField === 'self' || restrictions.targetField === 'opponent';
  const checkZone = Array.isArray(zones) && zones.length > 0;
  if (!checkOwner && !checkZone) return true;
  const container = findCardContainer(G, cardId);
  if (!container) return false;
  if (!matchesSourceOwner(container.playerId, restrictions.targetField, providerPlayerId)) {
    return false;
  }
  return !checkZone || zones.includes(container.zone as never);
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
    !matchesSourceContainer(
      G,
      evaluatingSourceCard.gameCardId,
      abilitySourceRestrictions,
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

function allowsTypeChoice(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  choiceKey: string | undefined,
  use: EffectiveTypeUse | undefined,
): boolean {
  // Selections offer both types. Only automatic checks need prior consent.
  if (!choiceKey || !use) return true;
  return G.fieldEffects.some(
    (effect) =>
      effect.type === 'effectiveTypeChoice' &&
      effect.sourceCardId === sourceCardId &&
      effect.playerId === playerId &&
      effect.choiceKey === choiceKey &&
      effect.use === use,
  );
}

// A history condition can visit every other play before returning to the first
// target. Guard only the condition being evaluated, across all targets.
const evaluatingGrants = new Set<string>();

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
  const scope = { playerId, turnPlayerId };
  const selection: Parameters<typeof liveEffectAbilities>[3] = {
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
      allowsTypeChoice(G, playerId, sourceCard.gameCardId, action.choiceKey, context.use) &&
      (!intrinsicOnly || action.intrinsic === true) &&
      matchesAbilitySourceScope(
        G,
        action.abilitySourceRestrictions,
        playerId,
        sourceCard.gameCardId,
        context,
      ),
  };
  for (const { action, sourceCardId } of activeTypeGrants(G, sourceCard, scope, selection)) {
    if (
      action.type === 'addEffectiveType' &&
      context.matchesPrintedRestrictions(targetCard, action.restrictions, sourceCardId, playerId)
    )
      return true;
  }
  return false;
}

function* activeTypeGrants(
  G: GameState,
  sourceCard: CardInstance,
  scope: Parameters<typeof liveEffectAbilities>[2],
  selection: Parameters<typeof liveEffectAbilities>[3],
) {
  const declarations = liveEffectAbilities(G, sourceCard, scope, {
    ...selection,
    conditionBasis: 'declaration',
  });
  for (const ability of declarations) {
    const sourceCardId = sourceCard.gameCardId;
    const key = JSON.stringify([sourceCardId, ability.id]);
    if (!grantConditionsMet(G, key, ability, sourceCardId, scope)) continue;
    for (const [index, action] of ability.actions.entries()) {
      if (!selection.selectAction?.(action)) continue;
      if (grantConditionsMet(G, key + ':' + index, action, sourceCardId, scope)) {
        yield { action, sourceCardId };
      }
    }
  }
}

function grantConditionsMet(
  G: GameState,
  key: string,
  item: Parameters<typeof conditionsMet>[1],
  sourceCardId: string,
  scope: Parameters<typeof liveEffectAbilities>[2],
): boolean {
  if (!item.conditions?.length) return true;
  if (evaluatingGrants.has(key)) return false;
  evaluatingGrants.add(key);
  try {
    return conditionsMet(G, item, sourceCardId, scope.playerId, scope);
  } finally {
    evaluatingGrants.delete(key);
  }
}
