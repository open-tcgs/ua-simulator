import { GameState } from '@core-types';
import { ResolverContext } from '../../../types';
import { getLegalSnipeTargetIds, getOpponentField, hasSnipe, getAttacker } from '../../../queries';
import { triggerAbilities } from '../../triggerAbility';

export function handleResolvingAttackTriggers(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): void {
  const { attackerId } = G.combatState;
  const attacker = getAttacker(G);
  if (!attacker || !attackerId) {
    G.combatState.phase = 'COMBAT_END';
    return;
  }

  // Side-Effect: Queue onAttack triggers
  triggerAbilities(
    G,
    'onAttack',
    {
      playerId: attackerId!,
      triggeringCardId: attacker.gameCardId,
      causeCardId: attacker.gameCardId,
    },
    ctx,
    [],
    true, // useBuffer
  );

  if (G.combatState.attackType === 'snipe' && hasSnipe(attacker, G)) {
    // If snipe, we need to select a unit target first
    G.combatState.phase = 'SNIPE_TARGETING';
    const oppField = getOpponentField(G, attackerId!);
    G.combatState.validTargetIds = getLegalSnipeTargetIds(
      G,
      attacker,
      attackerId!,
      oppField.frontLine,
    );
  } else {
    G.combatState.phase = 'LIFE_TARGETING';
  }
}
