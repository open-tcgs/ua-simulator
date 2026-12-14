import { GameState } from '@core-types';
import { ResolverContext } from '../../../types';
import { getAttacker } from '../../../queries';
import { triggerAbilities } from '../../triggerAbility';

function getBlockedAttackerCardId(G: GameState): string | undefined {
  const attacker = getAttacker(G);
  return attacker?.gameCardId ?? G.combatState.attackerCardId;
}

export function handleResolvingAttackBlockedTriggers(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): void {
  const attackerCardId = getBlockedAttackerCardId(G);
  const blockerCardId = G.combatState.blockerCardId;

  if (attackerCardId && blockerCardId) {
    triggerAbilities(
      G,
      'onAttackBlocked',
      {
        playerId: G.combatState.attackerId!,
        triggeringCardId: attackerCardId,
        causeCardId: attackerCardId,
        attackerCardId,
        blockerCardId,
      },
      ctx,
      [],
      true,
    );
  }

  G.combatState.phase = 'BATTLE_RESOLUTION';
}
