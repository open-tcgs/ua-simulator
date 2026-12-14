import { GameState } from '@core-types';
import { getValidTargetsForAction } from '../../queries';

export function revalidateSwitchStateTargets(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  targets: string[],
): boolean {
  const action = pending.ability.actions[G.activeResolution?.actionIndex ?? 0];
  if (action?.type !== 'switchState') return true;
  const validTargets = getValidTargetsForAction(
    G,
    action,
    pending.playerId,
    pending.sourceCardId,
    pending.context,
  );
  return targets.every((targetId) => validTargets.includes(targetId));
}
