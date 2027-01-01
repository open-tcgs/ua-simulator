import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { GameState, CardCondition } from '@core-types';
import { findCardById } from '../queries/findCardById';
import { publicTopReference } from './revealedEnergyComparison';
import { compare } from '../compare';
import { ConditionHandler } from './types';

type SavedScalarComparisonCondition = Extract<CardCondition, { type: 'savedScalarComparison' }>;

export const savedScalarComparisonHandler: ConditionHandler<SavedScalarComparisonCondition> = (
  G,
  condition,
) => {
  const scalar = G.activeResolution?.savedScalarResults?.[condition.resultKey];
  if (scalar === undefined) return false;

  if (condition.lookId !== undefined) {
    const reference = publicTopReference(G, condition.lookId);
    return !!reference && matchReferenceProfiles(reference, condition, scalar);
  }

  return matchLastCard(G, condition, scalar);
};

function matchLastCard(G: GameState, condition: SavedScalarComparisonCondition, scalar: number) {
  const lastMovedCardId = G.activeResolution?.lastMovedCardId;
  const lastMovedCard = lastMovedCardId ? findCardById(G, lastMovedCardId) : undefined;

  if (lastMovedCard) {
    const profileMatch = matchRevealedProfile(G, condition, lastMovedCard.gameCardId, scalar);
    if (profileMatch !== undefined) return profileMatch;
    return compare(resolveCardDefinition(lastMovedCard).requiredEnergy, condition.operator, scalar);
  }

  const reference = G.activeResolution?.lastRevealedCardReference;
  if (reference && (condition.operator === '==' || condition.operator === '!=')) {
    return matchReferenceProfiles(reference, condition, scalar);
  }

  return false;
}

function matchReferenceProfiles(
  reference: NonNullable<NonNullable<GameState['activeResolution']>['lastRevealedCardReference']>,
  condition: SavedScalarComparisonCondition,
  scalar: number,
): boolean {
  if (condition.operator !== '==' && condition.operator !== '!=') {
    return compare(
      Math.max(...reference.requiredEnergyProfiles.map((p) => p.requiredEnergy)),
      condition.operator,
      scalar,
    );
  }
  const matches = reference.requiredEnergyProfiles.some(
    (profile) => profile.requiredEnergy === scalar,
  );
  return condition.operator === '==' ? matches : !matches;
}

function matchRevealedProfile(
  G: GameState,
  condition: SavedScalarComparisonCondition,
  cardId: string,
  scalar: number,
): boolean | undefined {
  const reference = G.activeResolution?.lastRevealedCardReference;
  if (!reference || reference.cardId !== cardId) return undefined;
  if (condition.operator !== '==' && condition.operator !== '!=') return undefined;
  if (!reference.requiredEnergyProfiles || reference.requiredEnergyProfiles.length === 0) {
    return undefined;
  }
  return matchReferenceProfiles(reference, condition, scalar);
}
