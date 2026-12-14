import type { FieldEffect, GameState } from '@core-types';
import type { CardInstance } from '../atoms/runtimeCard';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { matchesRestrictions } from '../effectResolver/queries/matchesRestrictions';
import { projectResolvedCardAttributes } from './projectLegacyResolvedAttributes';

type NumericFieldEffect = Extract<
  FieldEffect,
  { type: 'modifyRequiredEnergy' | 'modifyEnergyGeneration' }
>;

function matchesResolvedEnergyEffect(
  G: GameState,
  card: CardInstance,
  effect: NumericFieldEffect,
): boolean {
  if (!matchesRestrictions(card, effect.targetRestrictions)) return false;
  if (effect.type !== 'modifyRequiredEnergy') return true;
  const { targetField, zones } = effect.targetRestrictions;
  if (!targetField && !zones) return true;

  const location = findCardContainer(G, card.gameCardId);
  if (!location) return false;
  if (zones && !zones.some((zone) => zone === location.zone)) return false;
  if (targetField === 'any') return true;
  return (location.playerId === effect.playerId) === (targetField !== 'opponent');
}

/** These resolved records use the stored card characteristics for matching. */
export function collectResolvedEnergyModifiers(
  G: GameState,
  card: CardInstance,
  type: NumericFieldEffect['type'],
): { field: number; turn: number; permanent: number } {
  const amounts = { field: 0, turn: 0, permanent: 0 };
  let storedCard: CardInstance | undefined;
  for (const effect of G.fieldEffects) {
    if (effect.type === type) {
      // Card-local storage preserves the legacy threshold basis without evaluating auras.
      storedCard ??= projectResolvedCardAttributes(G, card);
      if (matchesResolvedEnergyEffect(G, storedCard, effect)) amounts.field += effect.value;
    } else if (
      type === 'modifyEnergyGeneration' &&
      effect.type === 'resolvedCardAttribute' &&
      effect.attribute === 'energyGeneration' &&
      effect.targetCardId === card.gameCardId
    ) {
      const bucket = effect.duration === 'untilStartOfNextTurn' ? 'field' : effect.duration;
      amounts[bucket] += effect.amount;
    }
  }
  return amounts;
}

export function resolvedBpDelta(G: GameState | undefined, card: CardInstance): number {
  let total = card.tempBP ?? 0;
  for (const effect of G?.fieldEffects ?? []) {
    if (
      effect.type === 'resolvedCardAttribute' &&
      effect.targetCardId === card.gameCardId &&
      effect.attribute === 'bp' &&
      !effect.clearedOnMove
    ) {
      total += effect.amount;
    }
  }
  return total;
}
