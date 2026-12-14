import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { buildStatModifierEffect, getActiveBpStatModifierAmount } from './statModifier';

describe('statModifier passive field effect', () => {
  it('applies modifier-sign protection to a negative area aura and retains the positive aura', () => {
    const G = createTestGameState();
    const target = createTestCard({
      gameCardId: 'protected',
      abilities: [
        {
          id: 'ignore-negative-bp',
          timing: 'continuous',
          actions: [
            {
              type: 'grantTargetingProtection',
              target: 'self',
              duration: 'permanent',
              protections: [
                { actions: ['modifyBP'], modifierSign: 'negative', enforcement: { mode: 'block' } },
              ],
            },
          ],
        },
      ],
    });
    G.playerField.frontLine = [target, createTestCard({ gameCardId: 'unprotected' })];
    G.playerTwoField.frontLine = [
      createTestCard({
        gameCardId: 'aura',
        abilities: [
          {
            id: 'bp-auras',
            timing: 'continuous',
            actions: [-1000, 500].map((amount) => ({
              type: 'modifyBP',
              target: 'all',
              amount,
              restrictions: { targetField: 'opponent' },
            })),
          },
        ],
      }),
    ];

    expect(getActiveBpStatModifierAmount(G, target, '1')).toBe(500);
    expect(getActiveBpStatModifierAmount(G, G.playerField.frontLine[1]!, '1')).toBe(-500);
  });

  it('builds only all-target static BP modifier effects', () => {
    const source = createTestCard({ gameCardId: 'source' });
    const ability = {
      id: 'aura',
      timing: 'continuous' as const,
      actions: [],
    };

    expect(
      buildStatModifierEffect(
        source,
        ability,
        { type: 'modifyBP', target: 'self', amount: 500 },
        '0',
      ),
    ).toBeNull();
    expect(
      buildStatModifierEffect(
        source,
        ability,
        { type: 'modifyBP', target: 'all', amount: 500 },
        '0',
      ),
    ).toMatchObject({
      type: 'statModifier',
      amount: 500,
      sourceCardId: 'source',
      sourceAbilityId: 'aura',
    });
  });
});
