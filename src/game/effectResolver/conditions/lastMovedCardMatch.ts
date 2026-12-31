import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardCondition, GameState, CardInstance, FieldZone, CardRestrictions } from '@core-types';
import { ConditionHandler } from './types';
import type { TriggerContext } from '../types';
import { findCardById } from '../queries/findCardById';
import { getPlayerField } from '../queries/getPlayerField';
import { getZoneCards } from '../queries/getZoneCards';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { matchesBpReference } from '../queries/matchesBpReference';
import { getLastKnownFieldRequiredEnergy } from '../queries/getLastKnownFieldRequiredEnergy';
import { logger } from '@engine/utils';

const LAST_MOVED_MATCH_ZONES: FieldZone[] = [
  'frontLine',
  'energyLine',
  'hand',
  'sidelined',
  'removal',
  'deck',
  'life',
];

type RaidAwareContext = TriggerContext & {
  raidAdmission?: (raidCard: CardInstance, targetZone: 'frontLine' | 'energyLine') => boolean;
};

function getCardsAvailableForLastMovedMatch(G: GameState): CardInstance[] {
  const deckWindowCards = Object.values(G.activeResolution?.deckWindows ?? {}).flatMap((window) => [
    ...window.cards,
    ...window.selectedCards,
  ]);
  const playerIds = [G.playerId, G.playerTwoId].filter((id): id is string => id !== undefined);
  const fieldCards = playerIds.flatMap((playerId) => {
    const field = getPlayerField(G, playerId);
    return LAST_MOVED_MATCH_ZONES.flatMap((zone) => getZoneCards(field, zone));
  });

  return [...fieldCards, ...G.resolution, ...deckWindowCards].filter(
    (c): c is CardInstance => c !== null,
  );
}

function checkSourceZoneMatch(G: GameState, requiredZones?: string[]): boolean {
  if (!requiredZones?.length) return true;
  const sourceZone = G.activeResolution?.lastMovedCardSourceZone;
  return !!sourceZone && requiredZones.includes(sourceZone);
}

function resolveCardWithVisibility(
  G: GameState,
  card: CardInstance,
  requiredVisibility?: string,
): CardInstance {
  const visibilitySnapshot = G.activeResolution?.lastMovedCardSourceVisibility;
  if (requiredVisibility !== undefined && visibilitySnapshot !== undefined) {
    return { ...card, visibility: visibilitySnapshot };
  }
  return card;
}

function findLastMovedCard(G: GameState, lastMovedCardId: string): CardInstance | undefined {
  const allCards = getCardsAvailableForLastMovedMatch(G);
  return (
    allCards.find((c) => c.gameCardId === lastMovedCardId) ??
    findCardById(G, lastMovedCardId) ??
    undefined
  );
}

function matchesBaseRequiredEnergy(card: CardInstance, minimum?: number): boolean {
  return minimum === undefined || resolveCardDefinition(card).requiredEnergy >= minimum;
}

function matchesLastMovedCardPrerequisites(
  G: GameState,
  card: CardInstance,
  condition: Extract<CardCondition, { type: 'lastMovedCardMatch' }>,
): boolean {
  return (
    matchesBaseRequiredEnergy(card, condition.baseRequiredEnergyMin) &&
    checkSourceZoneMatch(G, condition.restrictions?.zones as string[] | undefined)
  );
}

export const lastMovedCardMatchHandler: ConditionHandler = (
  G: GameState,
  condition,
  sourceCardId: string,
  playerId: string,
  context,
): boolean => {
  if (condition.type !== 'lastMovedCardMatch') return false;

  if (condition.savedBpReferenceKey) {
    return matchSavedReference(
      G,
      condition.savedBpReferenceKey,
      condition.restrictions,
      sourceCardId,
      playerId,
    );
  }
  const lastMovedCardId = G.activeResolution?.lastMovedCardId;
  if (!lastMovedCardId) {
    logger.debug('[lastMovedCardMatch] No lastMovedCardId in activeResolution');
    return false;
  }

  const card = findLastMovedCard(G, lastMovedCardId);

  if (!card) {
    logger.warn(`[lastMovedCardMatch] Could not find card with ID ${lastMovedCardId}`);
    return false;
  }

  if (!matchesLastMovedCardPrerequisites(G, card, condition)) {
    return false;
  }

  const cardForCheck = resolveCardWithVisibility(G, card, condition.restrictions?.visibility);
  const restrictionsWithoutZones = { ...condition.restrictions };
  delete restrictionsWithoutZones.zones;

  const effectiveEnergy = resolveLastMovedEffectiveEnergy(G, lastMovedCardId);

  const result = matchesRestrictions(cardForCheck, restrictionsWithoutZones, {
    G,
    sourceCardId,
    playerId,
    raidAdmission: (context as RaidAwareContext | undefined)?.raidAdmission,
    effectiveEnergy,
  });
  logger.debug(`[lastMovedCardMatch] Result for card ${resolveCardDefinition(card).name} (${lastMovedCardId}): ${result}`);

  return result;
};

function resolveLastMovedEffectiveEnergy(
  G: GameState,
  lastMovedCardId: string,
): number | undefined {
  return (
    G.activeResolution?.lastMovedCardCurrentRequiredEnergy ??
    getLastKnownFieldRequiredEnergy(G, lastMovedCardId)
  );
}

function matchSavedReference(
  G: GameState,
  key: string,
  restrictions: CardRestrictions | undefined,
  sourceCardId: string,
  playerId: string,
): boolean {
  const reference = G.activeResolution?.savedBpReferences?.[key];
  const original = reference ? findCardById(G, reference.cardId) : undefined;
  if (!reference || !original || reference.ownerId !== playerId) return false;
  return matchesBpReference(G, original, reference, restrictions, playerId, sourceCardId);
}
