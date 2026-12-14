import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../test/factories';
import { getDamageReplacementProviders } from './damageReplacement';

describe('damage replacement provider discovery', () => {
  it('enumerates only unused Front Line providers in deterministic order', () => {
    const first = createTestCard({
      gameCardId: 'first',
      abilities: [
        createTestAbility({
          id: 'first-replacement',
          timing: 'continuous',
          oncePerTurn: true,
          damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
        }),
      ],
    });
    const second = createTestCard({
      gameCardId: 'second',
      abilities: [
        createTestAbility({
          id: 'second-replacement',
          timing: 'continuous',
          damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
        }),
      ],
    });
    const energy = createTestCard({
      gameCardId: 'energy',
      abilities: [
        createTestAbility({
          id: 'energy-replacement',
          timing: 'continuous',
          damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [first, second], energyLine: [energy] }),
    });

    expect(getDamageReplacementProviders(G, '0', 1)).toEqual([]);
    expect(getDamageReplacementProviders(G, '0', 2).map((entry) => entry.sourceCardId)).toEqual([
      'first',
      'second',
    ]);

    G.turnHistory.usedAbilities.push('first-replacement');
    expect(getDamageReplacementProviders(G, '0', 2).map((entry) => entry.sourceCardId)).toEqual([
      'second',
    ]);
  });
  it('honors live conditions and controller-scoped named usage before offering', () => {
    const ability = createTestAbility({
      id: 'conditional-packet',
      timing: 'continuous',
      namedOPT: 'packet-provider',
      damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
      conditions: [{ type: 'restCheck', operator: '>', value: 0 }],
    });
    const source = createTestCard({
      gameCardId: 'conditional-source',
      restForDuration: 0,
      abilities: [ability],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [source] }) });
    expect(getDamageReplacementProviders(G, '0', 2)).toEqual([]);
    source.restForDuration = 1;
    expect(getDamageReplacementProviders(G, '0', 2)).toHaveLength(1);
    G.turnHistory.usedNamedAbilities.push('1:packet-provider');
    expect(getDamageReplacementProviders(G, '0', 2)).toHaveLength(1);
    G.turnHistory.usedNamedAbilities.push('0:packet-provider');
    expect(getDamageReplacementProviders(G, '0', 2)).toEqual([]);
  });
});
