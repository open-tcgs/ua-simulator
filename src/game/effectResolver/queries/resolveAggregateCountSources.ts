import { optionalCardDefinition } from '../../selectors/cardDefinitionResolver';
import {
  AggregateCardRestrictions,
  AggregateCountSource,
  AggregateParentZone,
  CardInstance,
  CardRestrictions,
  Field,
  GameState,
} from '@core-types';
import type { FieldRequiredEnergySum } from '../../../types/abilities/counts/zoneAggregate';
import { getActiveRequiredEnergyProfiles } from './cardMatch/helpers/energyProfiles';
import { getOpponentField } from './getOpponentField';
import { getPlayerField } from './getPlayerField';
import { checkCardMatch } from './checkCardMatch';
import { normalizeUnderCardRestrictions } from './underCardVisibility';
import { getCountContribution } from './countContribution';

function getAggregateFields(
  G: GameState,
  playerId: string,
  targetField: AggregateCountSource['targetField'],
): Field[] {
  if (targetField === 'opponent') return [getOpponentField(G, playerId)];
  if (targetField === 'any') return [getPlayerField(G, playerId), getOpponentField(G, playerId)];
  return [getPlayerField(G, playerId)];
}

function getFieldZoneCards(field: Field, zones: AggregateParentZone[]): CardInstance[] {
  return zones.flatMap((zone) => field[zone]);
}

function asCardRestrictions(
  restrictions: AggregateCardRestrictions | undefined,
): CardRestrictions | undefined {
  return restrictions as CardRestrictions | undefined;
}

function matchesAggregateRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  G: GameState,
  playerId: string,
  sourceCardId?: string,
): boolean {
  return checkCardMatch(card, restrictions, {
    G,
    playerId,
    sourceCardId,
  });
}

function resolveFieldAggregateCards(
  G: GameState,
  playerId: string,
  source: Extract<AggregateCountSource, { source: 'fieldCount' }>,
  sourceCardId?: string,
): CardInstance[] {
  const zones = source.zones ?? ['frontLine', 'energyLine'];
  const restrictions = asCardRestrictions(source.restrictions);
  return getAggregateFields(G, playerId, source.targetField).flatMap((field) => {
    const cards = getFieldZoneCards(field, zones);
    return restrictions
      ? cards.filter((card) =>
          matchesAggregateRestrictions(card, restrictions, G, playerId, sourceCardId),
        )
      : cards;
  });
}

function resolveUnderCardAggregateCards(
  G: GameState,
  playerId: string,
  source: Extract<AggregateCountSource, { source: 'underCardAggregate' }>,
  sourceCardId?: string,
): CardInstance[] {
  const parentRestrictions = asCardRestrictions(source.parentRestrictions);
  const underCardRestrictions = normalizeUnderCardRestrictions(
    asCardRestrictions(source.underCardRestrictions),
  );

  return getAggregateFields(G, playerId, source.targetField).flatMap((field) => {
    const parentCards = getFieldZoneCards(field, source.parentZones);
    const matchingParents = parentRestrictions
      ? parentCards.filter((card) =>
          matchesAggregateRestrictions(card, parentRestrictions, G, playerId, sourceCardId),
        )
      : parentCards;
    const cardsUnder = matchingParents.flatMap((card) => card.cardsUnder ?? []);
    const matchingUnderCards = underCardRestrictions
      ? cardsUnder.filter((card) =>
          matchesAggregateRestrictions(card, underCardRestrictions, G, playerId, sourceCardId),
        )
      : cardsUnder;
    return matchingUnderCards;
  });
}

export function resolveAggregateCountSource(
  G: GameState,
  playerId: string,
  source: AggregateCountSource,
  sourceCardId?: string,
): number {
  const cards = resolveAggregateCountSourceCards(G, playerId, source, sourceCardId);
  if (source.source === 'fieldCount') {
    return (
      cards.length +
      getCountContribution(
        G,
        playerId,
        sourceCardId,
        cards,
        asCardRestrictions(source.restrictions),
      )
    );
  }

  return (
    cards.length +
    getCountContribution(
      G,
      playerId,
      sourceCardId,
      cards,
      asCardRestrictions(source.underCardRestrictions),
    )
  );
}

export function resolveAggregateCountSourceCards(
  G: GameState,
  playerId: string,
  source: AggregateCountSource,
  sourceCardId?: string,
): CardInstance[] {
  if (source.source === 'fieldCount') {
    return resolveFieldAggregateCards(G, playerId, source, sourceCardId);
  }

  return resolveUnderCardAggregateCards(G, playerId, source, sourceCardId);
}

export function resolveAggregateCountSourceCardsList(
  G: GameState,
  playerId: string,
  sources: AggregateCountSource[],
  sourceCardId?: string,
): CardInstance[] {
  return sources.flatMap((source) =>
    resolveAggregateCountSourceCards(G, playerId, source, sourceCardId),
  );
}

function fieldRequiredEnergy(G: GameState, playerId: string): number {
  const field = getPlayerField(G, playerId);
  let sum = 0;
  for (const card of [...field.frontLine, ...field.energyLine]) {
    if (optionalCardDefinition(card)?.type !== 'character') continue;
    // Profiles describe one character, even when it has several colors or energy identities.
    const profiles = getActiveRequiredEnergyProfiles(card, G, playerId);
    sum += Math.max(0, ...profiles.map((profile) => profile.requiredEnergy));
  }
  return sum;
}

export function resolveAggregateCountSources(
  G: GameState,
  playerId: string,
  sources: readonly (AggregateCountSource | FieldRequiredEnergySum)[],
  sourceCardId?: string,
): number {
  return sources.reduce(
    (total, source) =>
      total +
      (source.source === 'zoneAggregate'
        ? fieldRequiredEnergy(G, playerId)
        : resolveAggregateCountSource(G, playerId, source, sourceCardId)),
    0,
  );
}
