import { GameState } from '@core-types';
import { clearAttackResolvedBp } from '../../../../attributes/resolvedAttributeLifecycle';
import { clearResolvedFieldEffects } from '../../../resolvedFieldEffects';
import { ResolutionResult } from '../../../types';
import { newCombatState } from '../utils';
import { clearAttackScopedReplacements } from '../../../reactionRegistrations';
export function handleCombatEnd(G: GameState): ResolutionResult {
  const { attackerId, attackerCardId } = G.combatState;
  clearAttackResolvedBp(G);
  clearResolvedFieldEffects(
    G,
    (effect) => effect.type === 'resolvedAbilityGrant' && effect.duration === 'attack',
  );
  G.fieldEffects = G.fieldEffects.filter(
    (effect) => effect.type !== 'firstAttackKeyword' || effect.targetCardId !== attackerCardId,
  );
  clearAttackScopedReplacements(G);
  G.combatState = newCombatState();
  if (G.lifeTriggerWindows?.length) {
    G.lifeTriggerWindows = G.lifeTriggerWindows.filter((w) => w.unresolvedGroups.length > 0);
  }
  return { status: 'COMPLETE', playerId: attackerId! };
}
