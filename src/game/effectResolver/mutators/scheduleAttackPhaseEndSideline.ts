import type { GameState } from '@core-types';
import { recordResolvedAbilityGrant } from './resolvedAbilityGrants';

export function scheduleAttackPhaseEndSideline(G: GameState, cardId: string, playerId: string) {
  const id = 'sideline-at-attack-phase-end:' + cardId;
  const scheduled = G.fieldEffects.some(
    (effect) =>
      effect.type === 'resolvedAbilityGrant' &&
      effect.targetCardId === cardId &&
      effect.ability.id === id,
  );
  if (scheduled) return;
  recordResolvedAbilityGrant(
    G,
    {
      id,
      timing: 'onCombatPhaseEnd',
      description: 'At the end of the attack phase, sideline this character.',
      duration: 'turn',
      actions: [{ type: 'sideline', target: 'self' }],
    },
    { targetCardId: cardId, sourceCardId: cardId, playerId },
  );
}
