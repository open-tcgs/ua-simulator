import type { GameState } from '@core-types';
import { newCombatState } from '../atoms';
import { triggerAbilities } from '../effectResolver';
import { queueAbilityInstance } from '../effectResolver/mutators/queueAbilityInstance';
import { clearAttackScopedReplacements } from '../effectResolver/reactionRegistrations';

type MainPhaseContinuation = Extract<GameState['postResolutionAction'], { type: 'mainPhaseEnd' }>;
type EndTurnAfterAttack = Extract<MainPhaseContinuation['next'], { type: 'endTurn' }>;
const ATTACK_PHASE_END_TIMING = 'onCombatPhaseEnd';

export function beginAttackPhaseEnd(
  G: GameState,
  playerId: string,
  endTurn?: EndTurnAfterAttack,
): void {
  const attackPhaseEndTiming = ATTACK_PHASE_END_TIMING;
  G.postResolutionAction = endTurn
    ? { type: 'endTurn', playerId, status: 'resolvingAttackPhaseEnd', attackPhaseEndTiming }
    : { type: 'attackPhaseEnd', playerId, attackPhaseEndTiming };

  clearAttackScopedReplacements(G);
  queueAttackPhaseEndTriggers(G, playerId, endTurn);
  G.combatState = newCombatState();
  G.targetLife = false;
  G.targetUnit = false;
}

function queueAttackPhaseEndTriggers(
  G: GameState,
  playerId: string,
  endTurn?: EndTurnAfterAttack,
): void {
  const { timing, activation } = endTurn ?? {};
  if (timing === 'onAttackEnd' && activation) {
    // The legacy shortcut has a turn owner even when no individual attack is active.
    triggerAbilities(G, timing, { playerId, turnPlayerId: playerId, ...activation }, [], true);
  }

  triggerAbilities(G, ATTACK_PHASE_END_TIMING, { playerId }, [], true);
  if (!activation) return;

  // The shortcut confirms the selected ability and gives it priority over the trigger buffer.
  const index = G.triggerBuffer.findIndex(
    (trigger) =>
      trigger.playerId === playerId &&
      trigger.sourceCardId === activation.sourceCardId &&
      trigger.ability.id === activation.specificAbilityId,
  );
  if (index < 0) return;
  const [selected] = G.triggerBuffer.splice(index, 1);
  selected.context = { ...selected.context, playerId, preconfirmedOptional: true };
  queueAbilityInstance(G, selected);
}
