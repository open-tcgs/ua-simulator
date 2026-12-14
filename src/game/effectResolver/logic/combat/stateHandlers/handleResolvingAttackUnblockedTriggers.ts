import { GameState } from '@core-types';
import { ResolverContext } from '../../../types';
import { getAttacker } from '../../../queries';
import { triggerAbilities } from '../../triggerAbility';

/**
 * Resolves effects that happen immediately after an attack is confirmed
 * unblocked and before its life damage is applied.
 */
export function handleResolvingAttackUnblockedTriggers(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): void {
  const attacker = getAttacker(G);
  const { attackerId, blockerCardId } = G.combatState;

  if (attacker && attackerId) {
    triggerAbilities(
      G,
      'onAttackUnblocked',
      {
        playerId: attackerId,
        triggeringCardId: attacker.gameCardId,
        causeCardId: attacker.gameCardId,
        attackerCardId: attacker.gameCardId,
        battleResult: 'notBlocked',
        ...(blockerCardId ? { blockerCardId } : {}),
      },
      ctx,
      [],
      true,
    );
  }

  G.combatState.phase =
    G.combatState.attackType === 'snipe' ? 'BATTLE_RESOLUTION' : 'UNBLOCKED_LIFE_TARGETING';
}
