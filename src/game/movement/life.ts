import type { CardInstance } from '../atoms/runtimeCard';
import type { Field } from '../../types/gameState/field';
import type { GameState } from '../../types/gameState/state';
import type { LifeDamageTakenEvent } from '../../types/gameEvent/lifeDamageTaken';
import { placeCardInSideline } from './sidelineEntry';
import type { LifeDamageSelection } from './contracts';

export function selectLifeDamage(
  field: Field,
  count: number,
  chosenTargets?: string[],
): LifeDamageSelection {
  if (!chosenTargets) return { kind: 'count', count };
  const selected = new Set(chosenTargets);
  return {
    kind: 'indices',
    indices: field.life.flatMap((card, index) => (selected.has(card.gameCardId) ? [index] : [])),
  };
}

/** Stage the entire damage batch in Life-pile order before the caller dispatches triggers. */
export function stageLifeDamage(
  G: GameState,
  field: Field,
  selection: LifeDamageSelection,
  playerId: string,
  cause: LifeDamageTakenEvent['cause'],
  dealer?: LifeDamageTakenEvent['dealer'],
): CardInstance[] {
  const indices =
    selection.kind === 'count'
      ? field.life.slice(0, selection.count).map((_, index) => index)
      : selection.indices;
  const revealed = field.life.filter((_, index) => indices.includes(index));
  field.life = field.life.filter((_, index) => !indices.includes(index));
  G.resolution.push(...revealed);
  if (revealed.length > 0) {
    G.turnHistory.events.push({
      type: 'lifeDamageTaken',
      playerId,
      cause,
      count: revealed.length,
      ...(dealer && { dealer }),
    });
  }
  return revealed;
}

/** Settle an unclaimed Life trigger using the original trigger card and raw placement policy. */
export function settleUnclaimedLifeCard(
  G: GameState,
  field: Field,
  card: CardInstance,
  destination: 'hand' | 'sidelined',
  removeFromResolution: boolean,
): void {
  if (removeFromResolution) {
    const index = G.resolution.findIndex((candidate) => candidate.gameCardId === card.gameCardId);
    if (index !== -1) G.resolution.splice(index, 1);
  }
  if (destination === 'hand') {
    field.hand.push(card);
    return;
  }
  placeCardInSideline(G, field, card, 'life');
  G.turnHistory.sidelinedThisTurn = true;
}
