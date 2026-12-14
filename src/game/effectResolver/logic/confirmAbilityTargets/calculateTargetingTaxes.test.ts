import { describe, it, expect } from 'vitest';
import { calculateTargetingTaxes } from './calculateTargetingTaxes';
import {
  createTestGameState,
  createTestCard,
  createTestAbility,
  createTestField,
} from '../../../test/factories';
import { ProtectionRule } from '@core-types';

function taxRule(
  cost: NonNullable<Extract<ProtectionRule['enforcement'], { mode: 'tax' }>['cost']>,
  options: Omit<ProtectionRule, 'enforcement'> = {},
): ProtectionRule {
  return {
    sources: ['ability'],
    actions: ['all'],
    sourceOwner: 'opponent',
    ...options,
    enforcement: { mode: 'tax', cost },
  };
}

describe('calculateTargetingTaxes', () => {
  it('should return empty array if no targets are present', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: [],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });
    const pending = G.pendingAbilities[0];
    const taxes = calculateTargetingTaxes(G, pending);
    expect(taxes).toEqual([]);
  });

  it('should return taxes for a targeted card with tax protection', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({
          protection: [
            taxRule(
              { ap: 1 },
              {
                conditions: [{ type: 'sidelineCount', operator: '>=', value: 1 }],
              },
            ),
          ],
        }),
      ],
    });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      playerField: createTestField({
        sidelined: [createTestCard({ gameCardId: 'source-1' })],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const pending = G.pendingAbilities[0];
    const taxes = calculateTargetingTaxes(G, pending);
    expect(taxes).toHaveLength(1);
    expect(taxes[0].cardId).toBe('target-1');
    expect(taxes[0].tax.cost).toEqual({ ap: 1 });
  });

  it('should skip taxes if condition is not met', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({
          protection: [
            taxRule(
              { ap: 1 },
              {
                conditions: [{ type: 'sidelineCount', operator: '>=', value: 1 }],
              },
            ),
          ],
        }),
      ],
    });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      playerField: createTestField({
        sidelined: [],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const pending = G.pendingAbilities[0];
    const taxes = calculateTargetingTaxes(G, pending);
    expect(taxes).toEqual([]);
  });

  it('should skip taxes if restrictions do not match source card', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({
          protection: [
            taxRule(
              { ap: 1 },
              {
                sourceRestrictions: { color: ['red'] },
              },
            ),
          ],
        }),
      ],
    });

    const sourceCard = createTestCard({ gameCardId: 'source-1', color: 'yellow' });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      playerField: createTestField({
        sidelined: [sourceCard],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const pending = G.pendingAbilities[0];
    const taxes = calculateTargetingTaxes(G, pending);
    expect(taxes).toEqual([]);
  });

  it('should include taxes if restrictions match source card', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({
          protection: [
            taxRule(
              { ap: 1 },
              {
                sourceRestrictions: { color: ['red'] },
              },
            ),
          ],
        }),
      ],
    });

    const sourceCard = createTestCard({ gameCardId: 'source-1', color: 'red' });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      playerField: createTestField({
        sidelined: [sourceCard],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const pending = G.pendingAbilities[0];
    const taxes = calculateTargetingTaxes(G, pending);
    expect(taxes).toHaveLength(1);
    expect(taxes[0].tax.cost).toEqual({ ap: 1 });
  });

  it('should include taxes granted through tempAbilities', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      tempAbilities: [
        createTestAbility({
          protection: [taxRule({ ap: 1 })],
        }),
      ],
    });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      playerField: createTestField({
        sidelined: [createTestCard({ gameCardId: 'source-1' })],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const pending = G.pendingAbilities[0];
    const taxes = calculateTargetingTaxes(G, pending);
    expect(taxes).toHaveLength(1);
    expect(taxes[0].tax.cost).toEqual({ ap: 1 });
  });

  it('should not rediscover a tax already paid for this target in the current resolution', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({
          protection: [taxRule({ ap: 1 })],
        }),
      ],
    });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        actionIndex: 0,
        paidTaxCardIds: ['target-1'],
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      playerField: createTestField({
        sidelined: [createTestCard({ gameCardId: 'source-1' })],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const pending = G.pendingAbilities[0];
    const taxes = calculateTargetingTaxes(G, pending);
    expect(taxes).toEqual([]);
  });

  it('should dedupe equivalent taxes for the same target', () => {
    const duplicateTax = taxRule({ placeFromHandToSideline: true });
    const targetCard = createTestCard({
      gameCardId: 'target-1',
      abilities: [
        createTestAbility({ id: 'tax-a', protection: [duplicateTax] }),
        createTestAbility({ id: 'tax-b', protection: [duplicateTax] }),
      ],
    });

    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility(),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      playerField: createTestField({
        sidelined: [createTestCard({ gameCardId: 'source-1' })],
      }),
      playerTwoField: createTestField({
        frontLine: [targetCard],
      }),
    });

    const pending = G.pendingAbilities[0];
    const taxes = calculateTargetingTaxes(G, pending);
    expect(taxes).toHaveLength(1);
    expect(taxes[0].tax.cost).toEqual({ placeFromHandToSideline: true });
  });

  describe('Feature 2: ProtectionRule (New Schema) Taxes', () => {
    it('should return taxes defined using the new protection schema', () => {
      const targetCard = createTestCard({
        gameCardId: 'target-1',
        abilities: [
          {
            id: 'new-tax-ability',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                sources: ['ability'],
                actions: ['all'],
                enforcement: {
                  mode: 'tax',
                  cost: { ap: 1 },
                },
              },
            ],
          },
        ],
      });

      const G = createTestGameState({
        activeResolution: {
          ability: createTestAbility(),
          targets: ['target-1'],
          actionIndex: 0,
        },
        pendingAbilities: [
          {
            ability: createTestAbility(),
            sourceCardId: 'source-1',
            playerId: '0',
          },
        ],
        playerField: createTestField({
          sidelined: [createTestCard({ gameCardId: 'source-1' })],
        }),
        playerTwoField: createTestField({
          frontLine: [targetCard],
        }),
      });

      const pending = G.pendingAbilities[0];
      const taxes = calculateTargetingTaxes(G, pending);
      expect(taxes).toHaveLength(1);
      expect(taxes[0].cardId).toBe('target-1');
      expect(taxes[0].tax.cost).toEqual({ ap: 1 });
    });

    it('should support discard/sideline taxes in the new schema', () => {
      const targetCard = createTestCard({
        gameCardId: 'target-1',
        abilities: [
          {
            id: 'new-tax-ability-2',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                sources: ['ability'],
                actions: ['all'],
                enforcement: {
                  mode: 'tax',
                  cost: { placeFromHandToSideline: true },
                },
              },
            ],
          },
        ],
      });

      const G = createTestGameState({
        activeResolution: {
          ability: createTestAbility(),
          targets: ['target-1'],
          actionIndex: 0,
        },
        pendingAbilities: [
          {
            ability: createTestAbility(),
            sourceCardId: 'source-1',
            playerId: '0',
          },
        ],
        playerField: createTestField({
          sidelined: [createTestCard({ gameCardId: 'source-1' })],
        }),
        playerTwoField: createTestField({
          frontLine: [targetCard],
        }),
      });

      const pending = G.pendingAbilities[0];
      const taxes = calculateTargetingTaxes(G, pending);
      expect(taxes).toHaveLength(1);
      expect(taxes[0].tax.cost).toEqual({ placeFromHandToSideline: true });
    });
  });
});
