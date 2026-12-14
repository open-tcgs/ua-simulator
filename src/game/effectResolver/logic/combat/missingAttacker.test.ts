import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../../test/factories';
import { resolveCombatState } from './resolveCombatState';

function targetingState(phase: 'LIFE_TARGETING' | 'SNIPE_TARGETING') {
  return createTestGameState({
    playerField: createTestField({ frontLine: [] }),
    playerTwoField: createTestField({
      life: Array.from({ length: 5 }, (_, index) =>
        createTestCard({ gameCardId: `life-${index}` }),
      ),
    }),
    combatState: {
      phase,
      attackerId: '0',
      attackerCardId: 'attacker',
      attackerZone: 'frontLine',
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
    },
    targetLife: phase === 'LIFE_TARGETING',
    targetUnit: phase === 'SNIPE_TARGETING',
  });
}

describe('combat after attack triggers remove the attacker', () => {
  it.each(['LIFE_TARGETING', 'SNIPE_TARGETING'] as const)(
    'ends %s without requesting targets or dealing damage',
    (phase) => {
      const G = targetingState(phase);

      expect(resolveCombatState(G, { playerId: '0' })).toEqual({
        status: 'COMPLETE',
        playerId: '0',
      });
      expect(G.targetLife).toBe(false);
      expect(G.targetUnit).toBe(false);
      expect(G.combatState.attackerId).toBeNull();
      expect(G.playerTwoField.life).toHaveLength(5);
    },
  );

  it('does not resume the old attack when its card re-enters the field', () => {
    const G = targetingState('LIFE_TARGETING');
    G.combatState.attackerZone = undefined;
    G.combatState.attackerIndex = null;
    G.playerField.frontLine.push(createTestCard({ gameCardId: 'attacker' }));

    expect(resolveCombatState(G, { playerId: '0' }).status).toBe('COMPLETE');
    expect(G.targetLife).toBe(false);
    expect(G.playerTwoField.life).toHaveLength(5);
  });

  it('still requests life targets for an attacker that remains on the field', () => {
    const G = targetingState('LIFE_TARGETING');
    G.playerField.frontLine.push(createTestCard({ gameCardId: 'attacker' }));

    expect(resolveCombatState(G, { playerId: '0' })).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'combat',
      playerId: '0',
    });
    expect(G.targetLife).toBe(true);
    expect(G.combatState.attackerId).toBe('0');
  });
});
