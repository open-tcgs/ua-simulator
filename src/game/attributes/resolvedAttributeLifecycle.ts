import type { GameState } from '@core-types';
import type { CardInstance } from '../atoms/runtimeCard';
import { clearResolvedFieldEffects } from '../effectResolver/resolvedFieldEffects';

type LegacyBpEffect = NonNullable<CardInstance['tempBPEffects']>[number];

/** The legacy scalar already includes its duration entries until a turn boundary rebuilds it. */
export function refreshResolvedBp(
  G: GameState | undefined,
  card: CardInstance,
  keep: (effect: LegacyBpEffect) => boolean,
): void {
  const retained = (card.tempBPEffects ?? []).filter(keep);
  card.tempBP = retained.reduce((total, { amount }) => total + amount, 0);
  card.tempBPEffects = retained;

  if (
    !G?.fieldEffects.some(
      (effect) =>
        effect.type === 'resolvedCardAttribute' &&
        effect.attribute === 'bp' &&
        effect.targetCardId === card.gameCardId,
    )
  )
    return;
  G.fieldEffects = G.fieldEffects.filter((effect) => {
    if (
      effect.type !== 'resolvedCardAttribute' ||
      effect.attribute !== 'bp' ||
      effect.targetCardId !== card.gameCardId
    ) {
      return true;
    }
    if (
      effect.duration !== 'untilStartOfNextTurn' ||
      !keep({ amount: effect.amount, duration: effect.duration, sourcePlayerId: effect.playerId })
    ) {
      return false;
    }
    // The legacy boundary rebuilds the visible BP total from retained expiry records.
    delete effect.clearedOnMove;
    return true;
  });
}

export function clearMovedResolvedAttributes(G: GameState, cardId: string): void {
  if (
    !G.fieldEffects.some(
      (effect) => effect.type === 'resolvedCardAttribute' && effect.targetCardId === cardId,
    )
  )
    return;
  G.fieldEffects = G.fieldEffects.filter((effect) => {
    if (effect.type !== 'resolvedCardAttribute' || effect.targetCardId !== cardId) return true;
    if (effect.duration === 'turn' || effect.duration === 'attack') return false;
    if (effect.attribute === 'bp') effect.clearedOnMove = true;
    return true;
  });
}

export function clearAttackResolvedBp(G: GameState): void {
  clearResolvedFieldEffects(
    G,
    (effect) => effect.type === 'resolvedCardAttribute' && effect.duration === 'attack',
  );
}
