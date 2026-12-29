import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { GameState } from '@core-types';
import { CombatResolutionResult, ResolverContext } from '../../../types';
import { getAttacker, getPlayerField, isLegalBlocker } from '../../../queries';
import { isResting } from '../../../../selectors/cardRuntime';

export function handleBlockDeclaration(
  G: GameState,
  triggerPlayerId: string,
  _ctx?: ResolverContext,
): CombatResolutionResult | undefined {
  const { blockerIndex, targetedPlayer } = G.combatState;
  if (blockerIndex !== null && blockerIndex !== undefined) {
    const attacker = getAttacker(G);
    const defenderField = getPlayerField(G, targetedPlayer);
    const blocker = defenderField.frontLine[blockerIndex];

    if (!attacker || !blocker) {
      G.combatState.phase = 'COMBAT_END';
      G.combatState.error =
        'Inconsistent state: attacker or blocker missing during block declaration.';
      return { status: 'INVALID', playerId: triggerPlayerId };
    }

    // Blocking rests the character before any When Blocking abilities resolve.
    blocker.restForDuration = Math.max(blocker.restForDuration, 1);
    G.combatState.lifeToTarget = 0;
    G.combatState.blockerCardId = blocker.gameCardId;
    G.turnHistory.events.push({
      type: 'blockDeclared',
      playerId: targetedPlayer,
      blockerName: resolveCardDefinition(blocker).name,
      attackerName: resolveCardDefinition(attacker).name,
    });

    G.combatState.phase = 'RESOLVING_BLOCK_TRIGGERS';
    return;
  }
  const defenderField = getPlayerField(G, targetedPlayer);
  const hasLegalBlocker = defenderField.frontLine.some(
    (card) => !isResting(card) && isLegalBlocker(G, card, targetedPlayer, G.combatState),
  );

  if (!hasLegalBlocker) {
    G.combatState.phase = 'RESOLVING_ATTACK_UNBLOCKED_TRIGGERS';
    return;
  }
  return { status: 'WAITING_FOR_INPUT', stage: 'block', playerId: targetedPlayer };
}
