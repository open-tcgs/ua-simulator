import { describe, it, expect } from 'vitest';
import { clearCardUsedAbilities, markAbilityUsed } from './markAbilityUsed';
import { createTestCard, createTestGameState, createTestAbility } from '../../test/factories';

describe('markAbilityUsed', () => {
  it('should record oncePerTurn ability usage', () => {
    const G = createTestGameState();
    const ability = createTestAbility({ id: 'card-1-ACT-desc', oncePerTurn: true });

    markAbilityUsed(G, ability, '0');

    expect(G.turnHistory.usedAbilities).toContain('card-1-ACT-desc');
    expect(G.turnHistory.usedNamedAbilities).toHaveLength(0);
  });

  it('should record namedOPT ability usage', () => {
    const G = createTestGameState();
    const ability = createTestAbility({ namedOPT: 'MyNamedAbility' });

    markAbilityUsed(G, ability, '0');

    expect(G.turnHistory.usedNamedAbilities).toContain('0:MyNamedAbility');
    expect(G.turnHistory.usedAbilities).toHaveLength(0);
  });

  it('should record both oncePerTurn and namedOPT when present', () => {
    const G = createTestGameState();
    const ability = createTestAbility({
      id: 'card-1-ACT-desc',
      oncePerTurn: true,
      namedOPT: 'MultiLimit',
    });

    markAbilityUsed(G, ability, '1');

    expect(G.turnHistory.usedAbilities).toContain('card-1-ACT-desc');
    expect(G.turnHistory.usedNamedAbilities).toContain('1:MultiLimit');
  });

  it('should do nothing if neither oncePerTurn nor namedOPT is set', () => {
    const G = createTestGameState();
    const ability = createTestAbility({ oncePerTurn: false, namedOPT: undefined });

    markAbilityUsed(G, ability, '0');

    expect(G.turnHistory.usedAbilities).toHaveLength(0);
    expect(G.turnHistory.usedNamedAbilities).toHaveLength(0);
  });

  it('clearCardUsedAbilities clears only the given card abilities and preserves namedOPT', () => {
    const G = createTestGameState();
    const a1 = createTestAbility({ id: 'card-1-opt', oncePerTurn: true, namedOPT: 'SharedOPT' });
    const a2 = createTestAbility({ id: 'card-1-temp-opt', oncePerTurn: true });
    const other = createTestAbility({ id: 'card-2-opt', oncePerTurn: true });
    markAbilityUsed(G, a1, '0');
    markAbilityUsed(G, a2, '0');
    markAbilityUsed(G, other, '0');

    const card = createTestCard({
      gameCardId: 'card-1',
      abilities: [a1],
      tempAbilities: [a2],
    });
    clearCardUsedAbilities(G, card);

    expect(G.turnHistory.usedAbilities).toEqual(['card-2-opt']);
    expect(G.turnHistory.usedNamedAbilities).toEqual(['0:SharedOPT']);
  });
});
