import { createTestCard, createTestGameState } from '../../test/factories';
import { describe, expect, it } from 'vitest';
import { getPower } from '../queries/getPower';

describe('battle-only BP aura', () => {
  it('is visible to BP reads during block responses and only affects the known participants', () => {
    const G = createTestGameState();
    const abilities = [
      {
        id: 'battle-bp',
        timing: 'continuous',
        conditions: [{ type: 'inBattle' }],
        actions: [{ type: 'modifyBP', target: 'self', amount: 3000 }],
      },
    ] satisfies NonNullable<ReturnType<typeof createTestCard>['abilities']>;
    const attacker = createTestCard({ gameCardId: 'attacker', power: 2000, abilities });
    const defender = createTestCard({ gameCardId: 'defender', power: 2000, abilities });
    const other = createTestCard({ gameCardId: 'other', power: 2000, abilities });
    G.playerField.frontLine = [attacker, other];
    G.playerTwoField.frontLine = [defender];
    G.combatState.attackerCardId = 'attacker';
    G.combatState.phase = 'BLOCK_DECLARATION';
    expect(getPower(attacker, G)).toBe(2000);

    G.combatState.blockerCardId = 'defender';
    G.combatState.phase = 'RESOLVING_BLOCK_TRIGGERS';
    expect(getPower(attacker, G)).toBe(5000);
    expect(getPower(defender, G)).toBe(5000);
    expect(getPower(other, G)).toBe(2000);

    G.combatState.phase = 'RESOLVING_END_TRIGGERS';
    expect(getPower(attacker, G)).toBe(2000);
    expect(getPower(defender, G)).toBe(2000);
  });
});
