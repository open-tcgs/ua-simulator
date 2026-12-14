import { GameState, TargetingTax } from '@core-types';
import {
  getTargetingTaxesForCard,
  getTargetingTaxesForTargets,
} from '../../queries/targetingTaxes';

export function calculateTargetingTaxes(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): TargetingTax[] {
  const active = G.activeResolution;
  const targets = active?.targets || [];
  return getTargetingTaxesForTargets(
    G,
    targets,
    {
      sourceCardId: pending.sourceCardId,
      playerId: pending.playerId,
      context: pending.context,
      action: active?.ability?.actions[active.actionIndex ?? 0],
    },
    active?.paidTaxCardIds,
  );
}

export function getTaxesForCard(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  targetId: string,
): TargetingTax[] {
  return getTargetingTaxesForCard(G, targetId, {
    sourceCardId: pending.sourceCardId,
    playerId: pending.playerId,
    context: pending.context,
  });
}
