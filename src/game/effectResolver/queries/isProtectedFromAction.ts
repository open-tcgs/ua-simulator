import { ActionZones, CardInstance, EffectAction, GameState, ProtectedAction } from '@core-types';
import type { ProtectionOperationContext } from '../../../types/rules/protection';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { isMovementRestricted } from './isMovementRestricted';
import { isOwnerChosenMove } from './isOwnerChosenMove';
import { isTargetProtected } from './isTargetProtected';
import { isAreaTarget } from './resolveTargetIds';

/**
 * Checks if a card is protected from a specific action.
 * Delegates to the canonical targeting-protection evaluator so card-level,
 * ability-level, and field-effect protection all follow one code path.
 */
export function isProtectedFromAction(
  G: GameState,
  targetCard: CardInstance,
  actionType: ProtectedAction,
  playerId: string,
  destinationZone?: ActionZones,
  isAreaEffect?: boolean,
  modifierAmount?: number,
  sourceCardId?: string,
  operationContext?: ProtectionOperationContext,
): boolean {
  return isTargetProtected(
    G,
    targetCard,
    sourceCardId ?? G.activeResolution?.sourceCardId,
    playerId,
    actionType,
    destinationZone,
    'ability',
    undefined,
    isAreaEffect,
    modifierAmount,
    operationContext,
  );
}

function isSidelineAction(
  action: EffectAction,
): action is Extract<EffectAction, { type: 'sideline' | 'moveToZone' }> {
  return (
    action.type === 'sideline' ||
    (action.type === 'moveToZone' && action.destinationZone === 'sidelined')
  );
}

/**
 * Checks whether a sideline or moveToZone(sidelined) execution is blocked for
 * targetId, preserving area-effect and owner-chosen exemptions from choose-only
 * protection.
 */
export function isSidelineExecutionProtected(
  G: GameState,
  targetId: string,
  sourceCardId: string,
  playerId: string,
  action: EffectAction,
  turnPlayerId?: string,
): boolean {
  if (!isSidelineAction(action)) return false;

  const card = findCardById(G, targetId);
  if (!card) return false;

  if (
    action.type === 'sideline' &&
    isMovementRestricted(
      G,
      card,
      findCardContainer(G, targetId)?.playerId ?? playerId,
      'sidelined',
      {
        category: 'ability',
        sourcePlayerId: playerId,
      },
    )
  ) {
    return true;
  }

  return isTargetProtected(
    G,
    card,
    sourceCardId,
    playerId,
    action.type,
    action.type === 'moveToZone' ? action.destinationZone : undefined,
    'ability',
    turnPlayerId,
    isAreaTarget(action.target) || isOwnerChosenMove(G, action, playerId, targetId),
  );
}
