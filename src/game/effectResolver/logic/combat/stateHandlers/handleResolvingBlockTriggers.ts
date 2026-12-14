import { GameState } from '@core-types';
import { ResolverContext } from '../../../types';
import { getAttacker, getPlayerField } from '../../../queries';
import { triggerAbilities } from '../../triggerAbility';

export function handleResolvingBlockTriggers(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): void {
  const { blockerIndex } = G.combatState;
  const defenderId = G.combatState.targetedPlayer;
  const defenderField = getPlayerField(G, defenderId);
  const blocker = defenderField.frontLine[blockerIndex!];
  const attacker = getAttacker(G);

  if (blocker) {
    // Side-Effect: Queue whenBlocking triggers
    triggerAbilities(
      G,
      'whenBlocking',
      {
        playerId: defenderId,
        triggeringCardId: blocker.gameCardId,
        blockerCardId: blocker.gameCardId,
        ...(attacker ? { attackerCardId: attacker.gameCardId } : {}),
      },
      ctx,
      [],
      true, // useBuffer
    );
  }

  G.combatState.phase = 'RESOLVING_ATTACK_BLOCKED_TRIGGERS';
}
