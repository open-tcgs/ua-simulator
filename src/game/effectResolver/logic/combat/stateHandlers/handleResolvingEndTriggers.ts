import { GameState } from '@core-types';
import { clearAttackResolvedBp } from '../../../../attributes/resolvedAttributeLifecycle';
import { ResolverContext } from '../../../types';
import { getAttacker } from '../../../queries';
import { triggerAbilities } from '../../triggerAbility';

export function handleResolvingEndTriggers(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): void {
  // Battle outcomes and any resulting Life triggers have finished.
  clearAttackResolvedBp(G);
  const { attackerId, attackerCardId, battleResult, blockerCardId } = G.combatState;
  // Life triggers can remove the attacker before other cards observe the attack ending.
  const attackingCardId = attackerCardId ?? getAttacker(G)?.gameCardId;
  if (attackerId != null && attackingCardId) {
    triggerAbilities(
      G,
      'onAttackEnd',
      {
        playerId: attackerId,
        triggeringCardId: attackingCardId,
        causeCardId: attackingCardId,
        battleResult: battleResult ?? (blockerCardId ? undefined : 'notBlocked'),
        attackerCardId: attackingCardId,
        ...(blockerCardId ? { blockerCardId } : {}),
      },
      ctx,
      [],
      true, // useBuffer: let the FSM loop drain these
    );
  }
  G.combatState.phase = 'COMBAT_END';
}
