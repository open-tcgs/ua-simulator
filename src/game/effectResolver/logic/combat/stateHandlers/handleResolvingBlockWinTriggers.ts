import type { GameState } from '@core-types';
import type { ResolverContext, TriggerContext } from '../../../types';
import { getAttacker } from '../../../queries/getAttacker';
import { getPlayerField } from '../../../queries/getPlayerField';
import { triggerAbilities } from '../../triggerAbility';

/** Defender victory window for both declared blocks and Snipe battles. */
export function handleResolvingBlockWinTriggers(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): void {
  const combat = G.combatState;
  const blocker = getPlayerField(G, combat.targetedPlayer).frontLine.find(
    (card) => card.gameCardId === combat.blockerCardId,
  );
  if (combat.battleResult === 'loss' && blocker) {
    const attackerCardId = combat.attackerCardId ?? getAttacker(G)?.gameCardId;
    const context: TriggerContext = {
      playerId: combat.targetedPlayer,
      turnPlayerId: combat.attackerId ?? undefined,
      triggeringCardId: blocker.gameCardId,
      causeCardId: blocker.gameCardId,
      // The result is attacker-relative. Defender conditions invert it.
      battleResult: 'loss',
      blockerCardId: blocker.gameCardId,
      ...(attackerCardId ? { attackerCardId } : {}),
    };
    if (combat.attackType === 'life') {
      triggerAbilities(G, 'onBlockWin', context, ctx, [], true);
    }
    triggerAbilities(G, 'onBattleWin', context, ctx, [], true);
  }
  // Never enter attacker Impact after the defender won.
  combat.phase = 'RESOLVING_LIFE_TRIGGERS';
}
