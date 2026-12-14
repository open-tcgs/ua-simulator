import { CardAbility } from '@core-types';
import { describe, it, expect } from 'vitest';
import { resolveEffect } from '../effectResolver';
import { createTestGameState } from '../test/factories';

function setupTest() {
  const G = createTestGameState();
  G.playerField.apLine = [
    {
      name: 'AP 1',
      rarity: 'AP',
      effect: 'Gain 1 AP',
      isAvailable: true,
      isUsed: true,
      cardNumber: 'AP-1',
    },
    {
      name: 'AP 2',
      rarity: 'AP',
      effect: 'Gain 1 AP',
      isAvailable: true,
      isUsed: true,
      cardNumber: 'AP-2',
    },
    {
      name: 'AP 3',
      rarity: 'AP',
      effect: 'Gain 1 AP',
      isAvailable: false,
      isUsed: false,
      cardNumber: 'AP-3',
    },
  ];
  G.playerField.apAvailable = 0; // 2 used, so 0 available assuming max was 2.

  return { G };
}

describe('restandAp Action', () => {
  it('should restand specified amount of used AP cards and update apAvailable', () => {
    const { G } = setupTest();

    const ability: CardAbility = {
      id: 'test-restand',
      timing: 'onPlayed',
      description: 'Restand 1 AP',
      actions: [{ type: 'restandAp', count: 1 }],
    };

    resolveEffect(G, ability, 'source-id', '0');

    // Should have restood 1 AP
    const usedCount = G.playerField.apLine.filter((ap) => ap.isUsed).length;
    expect(usedCount).toBe(1); // Started with 2 used, restood 1 -> 1 used.
    expect(G.playerField.apAvailable).toBe(1); // Regained 1 AP
  });

  it('automatically restands the first eligible AP for an explicit mandatory selection', () => {
    const { G } = setupTest();
    const ability: CardAbility = {
      id: 'test-mandatory-restand',
      timing: 'onPlayed',
      actions: [{ type: 'restandAp', count: 1, selectionMin: 1, selectionMax: 1 }],
    };

    resolveEffect(G, ability, 'source-id', '0');

    expect(G.stage).not.toBe('pickApTarget');
    expect(G.playerField.apLine.map((ap) => ap.isUsed)).toEqual([false, true, false]);
  });

  it('should not restand unavailable AP cards', () => {
    const { G } = setupTest();
    // Set up a scenario where we try to restand more than available
    // But actually, we only care that it doesn't flip isavailable=false cards.
    // In setupTest, AP 3 is isAvailable=false. Let's make sure it doesn't get touched even if we ask for huge restand.

    // Let's modify setup slightly for this test to specific case
    G.playerField.apLine = [
      {
        name: 'AP 1',
        rarity: 'AP',
        effect: 'Gain 1 AP',
        isAvailable: true,
        isUsed: true,
        cardNumber: 'AP-1',
      },
      {
        name: 'AP 2',
        rarity: 'AP',
        effect: 'Gain 1 AP',
        isAvailable: false,
        isUsed: true,
        cardNumber: 'AP-2',
      }, // Should technically not happen in normal game but good for robustness check? Or strict adherence to user rule "If ap.isAvailable = false, then don't reset it"
    ];
    // Actually the user rule says "If ap.isAvailable = false, then don't reset it".
    // This implies we could technically have isAvailable=false AND isUsed=true?
    // Probably not in valid state, but if we do, we shouldn't touch it.
    // More likely, they mean "Don't count unavailable cards as candidates for restanding".
    //
    // Let's stick to the main test case:
    // We request restand 2. We have 2 used active, 1 unused inactive.

    G.playerField.apLine = [
      {
        name: 'AP 1',
        rarity: 'AP',
        effect: 'Gain 1 AP',
        isAvailable: true,
        isUsed: true,
        cardNumber: 'AP-1',
      },
      {
        name: 'AP 2',
        rarity: 'AP',
        effect: 'Gain 1 AP',
        isAvailable: true,
        isUsed: true,
        cardNumber: 'AP-2',
      },
      {
        name: 'AP 3',
        rarity: 'AP',
        effect: 'Gain 1 AP',
        isAvailable: false,
        isUsed: true,
        cardNumber: 'AP-3',
      }, // Hypothetically used but unavailable?
    ];
    G.playerField.apAvailable = 0;

    const ability: CardAbility = {
      id: 'test-restand-max',
      timing: 'onPlayed',
      description: 'Restand 3 AP',
      actions: [{ type: 'restandAp', count: 3 }],
    };

    resolveEffect(G, ability, 'source-id', '0');

    expect(G.playerField.apLine[0].isUsed).toBe(false);
    expect(G.playerField.apLine[1].isUsed).toBe(false);
    expect(G.playerField.apLine[2].isUsed).toBe(true); // Should NOT restand
    expect(G.playerField.apAvailable).toBe(2);
  });

  it('should update apAvailable when switching AP card to active via switchState', () => {
    const { G } = setupTest();

    const ability: CardAbility = {
      id: 'test-switch-ap',
      timing: 'onPlayed',
      description: 'Switch 1 AP to active',
      actions: [
        {
          type: 'switchState',
          state: 'active',
          target: 'choice',
          restrictions: {
            name: 'AP',
            maxSelection: 1,
          },
        },
      ],
    };

    resolveEffect(G, ability, 'source-id', '0');

    // Should have restood 1 AP
    const usedCount = G.playerField.apLine.filter((ap) => ap.isUsed).length;
    expect(usedCount).toBe(1); // 2 used -> 1 used

    // THIS IS THE EXPECTED FAILURE before fix
    expect(G.playerField.apAvailable).toBe(1);
  });
});
