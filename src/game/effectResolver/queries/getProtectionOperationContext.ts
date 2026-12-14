import { EffectAction, GameState } from '@core-types';
import type {
  ProtectionOperationContext,
  ProtectionOperationState,
} from '../../../types/rules/protection';
import { TriggerContext } from '../types';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import { getRecordedPlaySourceZone } from '../mutators/playedCardHistory';

export function getProtectionOperationContext(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): ProtectionOperationContext | undefined {
  const sourcePlayZone =
    context?.sourceCardId === sourceCardId && context.proposedPlaySourceZone
      ? context.proposedPlaySourceZone
      : getRecordedPlaySourceZone(G, sourceCardId, context?.playedCardOccurrence);
  const source = sourcePlayZone ? { sourcePlayZone } : undefined;
  if (action.type !== 'switchState') return source;
  const effectiveState = getEffectiveActionValue(G, action, sourceCardId, playerId, context);
  if (!isProtectionState(action.state) || !isProtectionState(effectiveState)) return source;
  return { requestedState: action.state, effectiveState, ...source };
}

function isProtectionState(value: unknown): value is ProtectionOperationState {
  return (
    typeof value === 'number' || value === 'active' || value === 'resting' || value === 'freeze'
  );
}
