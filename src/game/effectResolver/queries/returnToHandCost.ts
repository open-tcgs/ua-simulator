import type { CardAbility, Field, GameState } from '@core-types';
import { findDoesNotLeaveReplacement } from './findDoesNotLeaveReplacement';
import { matchesRestrictions } from './matchesRestrictions';

export function getReturnToHandCostTargets(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
): { targets: string[]; fallback?: string } {
  const payment = cost.returnToHand;
  if (!payment) return { targets: [] };

  const eligible = (['frontLine', 'energyLine'] as const).flatMap((zone) =>
    field[zone].filter(
      (card) =>
        card &&
        !findDoesNotLeaveReplacement(
          G,
          card,
          { playerId, zone },
          'hand',
          { category: 'cost', sourcePlayerId: playerId, sourceCardId },
          undefined,
          'cannotReturnToHand',
        ),
    ),
  );
  const targets = eligible
    .filter((card) => matchesRestrictions(card, payment.restrictions, { G, sourceCardId }))
    .map((card) => card.gameCardId);
  const fallback =
    payment.fallbackSelf &&
    targets.length === 0 &&
    (eligible.some((card) => card.gameCardId === sourceCardId) ||
      ![...field.frontLine, ...field.energyLine].some((card) => card?.gameCardId === sourceCardId))
      ? sourceCardId
      : undefined;
  return { targets, fallback };
}
