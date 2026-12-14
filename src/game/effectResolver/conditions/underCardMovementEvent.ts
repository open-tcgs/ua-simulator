import type { ConditionBranch, ConditionHandler } from './types';
import type { UnderCardMovement } from '../../../types/gameEvent/underCardMovement';
import { matchesName } from '@engine/utils/cards';

export const underCardMovementEventHandler: ConditionHandler<
  ConditionBranch<'underCardMovementEvent'>
> = (_G, condition, sourceCardId, playerId, context) => {
  const movement = context?.underCardMovement;
  if (
    !movement ||
    movement.hostOwnerId !== playerId ||
    movement.destinationOwnerId !== playerId ||
    movement.to !== condition.to ||
    (movement.previousVisibility !== 'private' && movement.previousVisibility !== 'hidden')
  ) {
    return false;
  }

  return matchesFormerHost(movement, condition, sourceCardId);
};

function matchesFormerHost(
  movement: UnderCardMovement,
  condition: ConditionBranch<'underCardMovementEvent'>,
  sourceCardId: string,
): boolean {
  if (condition.to === 'hand' && movement.hostCardId !== sourceCardId) return false;
  const host = movement.hostCardSnapshot;
  if (
    condition.to === 'sidelined' &&
    (host?.type !== 'character' ||
      (movement.hostZone !== 'frontLine' && movement.hostZone !== 'energyLine'))
  ) {
    return false;
  }
  return (
    condition.excludeHostName === undefined ||
    (!!host && !matchesName(host, condition.excludeHostName, { effectiveName: host.effectiveName }))
  );
}
