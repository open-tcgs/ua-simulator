import { CardInstance, GameState, INVALID_MOVE } from '@core-types';
import { isRaidTargetMatch } from '@engine/utils';
import { getEffectiveCardName } from '../../../queries/getEffectiveCardName';
/**
 * Validates the raid source card and target card against raid rules.
 */
export function validateRaidTarget(
  raidCard: CardInstance | null,
  targetCard: CardInstance | null,
  targetInfo: { zone: string; playerId: string } | null,
  currentPlayerId: string,
  context?: { G?: GameState; playerId?: string },
): true | typeof INVALID_MOVE {
  if (
    !raidCard ||
    !targetCard ||
    !targetInfo ||
    !isValidRaidTargetInput(raidCard, targetCard, targetInfo, currentPlayerId)
  ) {
    return INVALID_MOVE;
  }

  const matchContext = context?.G
    ? {
        ...context,
        effectiveName: (card: CardInstance) =>
          getEffectiveCardName(context.G!, card, context.playerId ?? currentPlayerId),
      }
    : (context ?? { playerId: currentPlayerId });
  if (!isRaidTargetMatch(raidCard, targetCard, matchContext)) {
    return INVALID_MOVE;
  }

  return true;
}

function isValidRaidTargetInput(
  raidCard: CardInstance | null,
  targetCard: CardInstance | null,
  targetInfo: { zone: string; playerId: string } | null,
  currentPlayerId: string,
): raidCard is CardInstance {
  return Boolean(
    raidCard &&
    targetCard &&
    targetInfo &&
    targetInfo.playerId === currentPlayerId &&
    (targetInfo.zone === 'frontLine' || targetInfo.zone === 'energyLine'),
  );
}
