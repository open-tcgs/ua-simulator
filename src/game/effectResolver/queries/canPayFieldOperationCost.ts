import type { GameState } from '../../../types/gameState/state';
import type { CardInstance } from '../../atoms/runtimeCard';
import type { TriggerContext } from '../types';
import { findCardContainer } from './findCardContainer';
import { isTargetProtected } from './isTargetProtected';
import { isMovementRestricted } from './isMovementRestricted';

/** Actual payment operations ignore choose protection and targeting taxes. */
export function canPayFieldOperationCost(
  G: GameState,
  operation: 'rest' | 'sideline',
  target: CardInstance,
  payingPlayerId: string,
  sourceCardId: string,
  context?: TriggerContext,
): boolean {
  if (operation === 'rest' && target.restForDuration !== 0) return false;
  const location = findCardContainer(G, target.gameCardId);
  if (!location || location.playerId !== payingPlayerId) return false;
  if (location.zone !== 'frontLine' && location.zone !== 'energyLine') return false;
  return operation === 'sideline'
    ? canPaySidelineOperation(G, target, sourceCardId, payingPlayerId, context)
    : canPayRestOperation(G, target, sourceCardId, payingPlayerId, context);
}

function canPaySidelineOperation(
  G: GameState,
  target: CardInstance,
  sourceCardId: string,
  payingPlayerId: string,
  context?: TriggerContext,
): boolean {
  const directSidelineProtection = isTargetProtected(
    G,
    target,
    sourceCardId,
    payingPlayerId,
    'sideline',
    undefined,
    'cost',
    context?.turnPlayerId,
  );
  const moveToSidelineProtection = isTargetProtected(
    G,
    target,
    sourceCardId,
    payingPlayerId,
    'moveToZone',
    'sidelined',
    'cost',
    context?.turnPlayerId,
  );
  const owner = findCardContainer(G, target.gameCardId)?.playerId;
  const movementRestricted =
    !!owner &&
    isMovementRestricted(G, target, owner, 'sidelined', {
      category: 'cost',
      sourcePlayerId: payingPlayerId,
    });
  return !directSidelineProtection && !moveToSidelineProtection && !movementRestricted;
}

function canPayRestOperation(
  G: GameState,
  target: CardInstance,
  sourceCardId: string,
  payingPlayerId: string,
  context?: TriggerContext,
): boolean {
  return !isTargetProtected(
    G,
    target,
    sourceCardId,
    payingPlayerId,
    'switchState',
    undefined,
    'cost',
    context?.turnPlayerId,
    false,
    undefined,
    { requestedState: 'resting', effectiveState: 'resting' },
  );
}
