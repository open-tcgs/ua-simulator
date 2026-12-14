import { describe, it, expect } from 'vitest';
import { handleCombatEnd } from './handleCombatEnd';
import { createTestGameState } from '../../../../test/factories';
import { recordResolvedAbilityGrant } from '../../../mutators/resolvedAbilityGrants';

describe('handleCombatEnd', () => {
  it('returns COMPLETE and resets combatState', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.phase = 'COMBAT_END';
    G.fieldEffects = [
      {
        type: 'replacementEffect',
        effectType: 'battleLossStays',
        sourceCardId: 'blocker',
        playerId: '1',
        duration: 'attack',
      },
      {
        type: 'replacementEffect',
        effectType: 'battleLossStays',
        sourceCardId: 'attacker',
        playerId: '0',
        duration: 'turn',
      },
    ];

    const result = handleCombatEnd(G);

    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
    expect(G.combatState.phase).toBe('ATTACK_DECLARATION'); // default phase in newCombatState
    expect(G.fieldEffects.map((effect) => effect.sourceCardId)).toEqual(['attacker']);
  });

  it('clears attack-duration ability grants and preserves turn-duration grants', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    const provenance = { playerId: '1', sourceCardId: 'blocker', targetCardId: 'blocker' };
    for (const duration of ['attack', 'turn'] as const) {
      recordResolvedAbilityGrant(
        G,
        { id: duration, timing: 'onBlockWin', actions: [], duration },
        provenance,
      );
    }

    handleCombatEnd(G);

    expect(G.fieldEffects).toEqual([
      expect.objectContaining({ type: 'resolvedAbilityGrant', duration: 'turn' }),
    ]);
  });
});
