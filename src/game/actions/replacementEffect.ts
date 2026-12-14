import { GameState, ReplacementEffectAction } from '@core-types';
import { ResolverContext } from '../effectResolver/types';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { registerReplacement } from '../effectResolver/reactionRegistrations';

function registerBattleLossStay(
  G: GameState,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): number {
  const { attackType, blockerIndex, targetedPlayer } = G.combatState;
  const blocker =
    blockerIndex == null ? undefined : getPlayerField(G, playerId).frontLine[blockerIndex];
  if (
    attackType === 'life' &&
    targetedPlayer === playerId &&
    blocker?.gameCardId === sourceCardId &&
    ctx?.sourceTiming === 'whenBlocking'
  ) {
    G.combatState.battleLossStayCardId = sourceCardId;
    return 1;
  }
  return 0;
}

function replacementDuration(action: ReplacementEffectAction) {
  if (action.effectType === 'battleLossStays' && action.duration === 'attack') return 'attack';
  return action.duration === 'permanent' ? 'permanent' : 'turn';
}

export const replacementEffectHandler = (
  G: GameState,
  action: ReplacementEffectAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number => {
  if (action.effectType === 'battleLossStaysSelf') {
    return registerBattleLossStay(G, sourceCardId, playerId, ctx);
  }

  const duration = replacementDuration(action);
  if (duration === 'attack' && G.combatState?.blockerCardId !== sourceCardId) return 0;

  registerReplacement(
    G,
    {
      type: 'replacementEffect',
      value: action.effectType,
      effectType: action.effectType,
      sourceCardId,
      playerId,
      duration,
      oneShot: action.oneShot,
      consume: action.consume,
      activationMatcher: action.activationMatcher,
      targetReplacement: action.targetReplacement,
    },
    G.activeResolution?.resolutionDecision?.decisionId ?? ctx?.triggerContext?.correlationId,
  );
  return 0;
};
