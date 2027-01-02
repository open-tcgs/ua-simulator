import { getCardProperty, resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { findCardById } from '../../findCardById';
import {
  anyRequiredEnergyProfileMatches,
  currentRequirement,
  hasEffectiveEnergyRestriction,
} from '../helpers/energyProfiles';
import { resolveDynamicBp } from '../../resolveDynamicBp';
import { resolveLastChosenTargetIds, sameTargets } from '../../resolveLastChosenTargetIds';
import { logMatchFail } from '../matchLogger';
import {
  getActiveCardNameReplacement,
  getActiveConditionalAliasNames,
  getEffectiveCardName,
} from '../../getEffectiveCardName';
import { getRuleCardNames } from '@engine/utils';
import { extractCardSerialStem } from '@engine/utils';
import type { CardMatchContext } from '../types';
import { resolveComparableBp } from './power';

export function checkDynamicReferenceRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: CardMatchContext,
): boolean {
  return (
    checkEffectiveRequiredEnergy(card, restrictions, context) &&
    checkLastMovedCardAttributeMatch(card, restrictions, context) &&
    checkChosenCardPropertiesMatch(card, restrictions, context) &&
    checkChosenCardPropertiesExclude(card, restrictions, context) &&
    checkSourceCardPropertiesMatch(card, restrictions, context) &&
    checkSavedScalarRequiredEnergy(card, restrictions, context)
  );
}

export function checkEffectiveRequiredEnergy(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext,
): boolean {
  if (!hasEffectiveEnergyRestriction(r)) return true;

  const { G, playerId, sourceCardId, effectiveEnergy } = context;
  if (resolveCardDefinition(card).alternateRequiredEnergy?.some((profile) => profile.zones === 'all')) {
    return matchesEffectiveProfile(card, r, context);
  }
  const energy = currentRequirement(card, G, playerId, effectiveEnergy);
  const max = getEffectiveRequiredEnergyMax(r, G, playerId, sourceCardId);

  if (r.effectiveRequiredEnergyMin !== undefined && energy < r.effectiveRequiredEnergyMin) {
    logMatchFail(card, `effectiveRequiredEnergyMin (${energy} < ${r.effectiveRequiredEnergyMin})`);
    return false;
  }
  if (max !== undefined && energy > max) {
    logMatchFail(card, `effectiveRequiredEnergyMax (${energy} > ${max})`);
    return false;
  }
  return true;
}

function matchesEffectiveProfile(
  card: CardInstance,
  r: CardRestrictions,
  { G, playerId, sourceCardId, effectiveEnergy }: CardMatchContext,
): boolean {
  const max = getEffectiveRequiredEnergyMax(r, G, playerId, sourceCardId);
  // A single profile must satisfy the normal and effective bounds together.
  return anyRequiredEnergyProfileMatches(
    card,
    {
      color: r.color,
      energyMin: Math.max(r.energyMin ?? 0, r.effectiveRequiredEnergyMin ?? 0),
      energyMax: Math.min(r.energyMax ?? Infinity, max ?? Infinity),
    },
    G,
    playerId,
    effectiveEnergy,
  );
}

export function getEffectiveRequiredEnergyMax(
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
  sourceCardId?: string,
): number | undefined {
  let max = r.effectiveRequiredEnergyMax;
  if (r.effectiveRequiredEnergyMaxDynamic && G && playerId) {
    const dynamicMax = resolveDynamicBp(
      G,
      playerId,
      r.effectiveRequiredEnergyMaxDynamic,
      sourceCardId,
    );
    max = max !== undefined ? Math.min(max, dynamicMax) : dynamicMax;
  }
  return max;
}

export function checkSavedScalarRequiredEnergy(
  card: CardInstance,
  r: CardRestrictions,
  context: { G?: GameState },
): boolean {
  const resultKey = r.matchesSavedScalarRequiredEnergy?.resultKey;
  if (!resultKey) return true;

  const scalar = context.G?.activeResolution?.savedScalarResults?.[resultKey];
  if (scalar === undefined) {
    logMatchFail(card, 'matchesSavedScalarRequiredEnergy (saved scalar missing)');
    return false;
  }

  if (resolveCardDefinition(card).requiredEnergy !== scalar) {
    logMatchFail(card, `matchesSavedScalarRequiredEnergy (${resolveCardDefinition(card).requiredEnergy} !== ${scalar})`);
    return false;
  }

  return true;
}

export function checkSourceCardPropertiesMatch(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext,
): boolean {
  const properties = r.matchesSourceCardProperties;
  if (!properties?.length) return true;

  const { G, sourceCardId, turnPlayerId } = context;
  const sourceCard = G && sourceCardId ? findCardById(G, sourceCardId) : undefined;
  if (!sourceCard) {
    logMatchFail(card, 'matchesSourceCardProperties (source card missing)');
    return false;
  }

  const matches = properties.every((property) => {
    if (property === 'cardNumber') return card.cardNumber === sourceCard.cardNumber;
    if (property === 'currentBp') {
      const candidateBp = resolveComparableBp(card, 'current', context);
      const sourceBp = resolveComparableBp(sourceCard, 'current', { G, turnPlayerId });
      return candidateBp === sourceBp;
    }
    return false;
  });

  if (!matches) {
    logMatchFail(card, `matchesSourceCardProperties (${properties.join(',')})`);
    return false;
  }

  return true;
}

export function checkChosenCardPropertiesMatch(
  card: CardInstance,
  r: CardRestrictions,
  context: { G?: GameState },
): boolean {
  const properties = r.matchesChosenCardProperties;
  if (!properties?.length) return true;

  const referenceCard = getLatestChosenReferenceCard(context.G);
  if (!referenceCard) {
    logMatchFail(card, 'matchesChosenCardProperties (chosen reference missing)');
    return false;
  }

  const matches = properties.every((property) =>
    chosenCardPropertyMatches(card, referenceCard, property, context),
  );

  if (!matches) {
    logMatchFail(card, `matchesChosenCardProperties (${properties.join(',')})`);
    return false;
  }

  return true;
}

export function checkChosenCardPropertiesExclude(
  card: CardInstance,
  r: CardRestrictions,
  context: { G?: GameState },
): boolean {
  const properties = r.excludesChosenCardProperties;
  if (!properties?.length) return true;

  const referenceCard = getLatestChosenReferenceCard(context.G);
  if (!referenceCard) {
    logMatchFail(card, 'excludesChosenCardProperties (chosen reference missing)');
    return false;
  }

  const excluded = properties.some((property) =>
    chosenCardPropertyMatches(card, referenceCard, property, context),
  );
  if (excluded) {
    logMatchFail(card, `excludesChosenCardProperties (${properties.join(',')})`);
    return false;
  }

  return true;
}

export function getLatestChosenReferenceCard(G?: GameState): CardInstance | undefined {
  const referenceCardId = getLatestChosenReferenceCardId(G);
  return G && referenceCardId ? (findCardById(G, referenceCardId) ?? undefined) : undefined;
}

export function getLatestChosenReferenceCardId(G?: GameState): string | undefined {
  return G ? resolveLastChosenTargetIds(G)[0] : undefined;
}

export { sameTargets };

/**
 * Names a card counts as when a conditional alias is involved. An active live
 * name replacement is the card's only name, even when it equals the printed
 * name. Otherwise the names are the rule names plus static aliases and the
 * active conditional aliases.
 */
function comparableNames(
  G: GameState,
  card: CardInstance,
  effectiveName: string,
  aliases: readonly string[],
): string[] {
  const replacement = getActiveCardNameReplacement(G, card);
  if (replacement !== undefined) return [replacement];
  const definition = resolveCardDefinition(card);
  return [
    effectiveName,
    ...getRuleCardNames(definition, effectiveName),
    ...(definition.aliases ?? []),
    ...aliases,
  ];
}

function chosenCardNameMatches(
  card: CardInstance,
  referenceCard: CardInstance,
  context: { G?: GameState; cardOwnerId?: string },
): boolean {
    const cardName = context.G
      ? getEffectiveCardName(context.G, card, context.cardOwnerId)
      : resolveCardDefinition(card).name;
    const referenceName = context.G
      ? getEffectiveCardName(context.G, referenceCard)
      : resolveCardDefinition(referenceCard).name;
    if (!context.G) return cardName === referenceName;
    const cardAliases = getActiveConditionalAliasNames(context.G, card, context.cardOwnerId);
    const referenceAliases = getActiveConditionalAliasNames(context.G, referenceCard);
    if (!cardAliases.length && !referenceAliases.length) return cardName === referenceName;
    const referenceNames = new Set(comparableNames(context.G, referenceCard, referenceName, referenceAliases));
    return comparableNames(context.G, card, cardName, cardAliases).some((name) =>
      referenceNames.has(name),
    );
  }

export function chosenCardPropertyMatches(
  card: CardInstance,
  referenceCard: CardInstance,
  property: NonNullable<CardRestrictions['matchesChosenCardProperties']>[number],
  context: { G?: GameState; cardOwnerId?: string },
): boolean {
  if (property === 'name') return chosenCardNameMatches(card, referenceCard, context);
  if (property === 'requiredEnergy') {
    return resolveCardDefinition(card).requiredEnergy === resolveCardDefinition(referenceCard).requiredEnergy;
  }
  if (property === 'cardNumber') {
    return (
      extractCardSerialStem(card.cardNumber) === extractCardSerialStem(referenceCard.cardNumber)
    );
  }
  return false;
}

export function checkLastMovedCardAttributeMatch(
  card: CardInstance,
  r: CardRestrictions,
  context: { G?: GameState },
): boolean {
  const attributes = r.matchesLastMovedCardAnyOf;
  if (!attributes?.length) return true;

  const lastMovedCardId = context.G?.activeResolution?.lastMovedCardId;
  const lastMovedCard = lastMovedCardId ? findCardById(context.G!, lastMovedCardId) : undefined;
  if (!lastMovedCard) {
    logMatchFail(card, 'matchesLastMovedCardAnyOf (lastMovedCard missing)');
    return false;
  }

  const matches = attributes.some(
    (attribute) =>
      getComparableAttributeValue(card, attribute) ===
      getComparableAttributeValue(lastMovedCard, attribute),
  );

  if (!matches) {
    logMatchFail(card, `matchesLastMovedCardAnyOf (${attributes.join(',')})`);
    return false;
  }

  return true;
}

export function getComparableAttributeValue(
  card: CardInstance,
  attribute: NonNullable<CardRestrictions['matchesLastMovedCardAnyOf']>[number],
): number | undefined {
  if (attribute === 'requiredEnergy') return resolveCardDefinition(card).requiredEnergy;
  return resolveCardDefinition(card).power ?? undefined;
}

export function checkUniquePropertyRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
  chosenTargets?: string[],
): boolean {
  if (r.uniqueProperty && G && chosenTargets) {
    const prop = r.uniqueProperty;
    const chosenCards = chosenTargets
      .map((id) => findCardById(G, id))
      .filter(Boolean) as CardInstance[];
    const propValue = getCardProperty(card, prop);
    if (chosenCards.some((c) => getCardProperty(c, prop) === propValue)) return false;
  }
  return true;
}
