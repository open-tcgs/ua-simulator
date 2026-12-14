import { GameState } from '@core-types';
import { ResolutionResult, ResolverContext, TriggerContext } from '../../../types';
import { getAttacker, getPlayerField } from '../../../queries';
import { offerImpactTriggerOrder } from '../impactTriggerOrder';
import { getBattleImpactValue } from './handleImpactLifeTargeting';
import { triggerAbilities } from '../../triggerAbility';

export function handleResolvingAttackWinTriggers(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): ResolutionResult | void {
  G.combatState.phase = 'IMPACT_LIFE_TARGETING';
  const attacker = getAttacker(G);
  const { attackerId, blockerCardId, battleResult, targetedPlayer } = G.combatState;
  if (attacker && attackerId && battleResult === 'win') {
    const context: TriggerContext = {
      playerId: attackerId,
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
      battleResult: 'win',
      attackerCardId: attacker.gameCardId,
      ...(blockerCardId ? { blockerCardId } : {}),
    };
    triggerAbilities(G, 'onAttackWin', context, ctx, [], true);
    triggerAbilities(G, 'onBattleWin', context, ctx, [], true);
    const impact = getBattleImpactValue(G);
    if (impact > 0 && getPlayerField(G, targetedPlayer).life.length > 0) {
      return offerImpactTriggerOrder(G, attackerId, attacker.gameCardId, impact);
    }
  }
}
