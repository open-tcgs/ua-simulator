import { describe, it, expect } from 'vitest';
import { resolveDynamicBp } from './resolveDynamicBp';
import {
  createTestAbility,
  createTestCard,
  createTestGameState,
  createTestField,
} from '../../test/factories';

describe('resolveDynamicBp', () => {
  it('should compute base value when count is zero', () => {
    const G = createTestGameState({
      playerField: createTestField({ removal: [] }),
    });
    const config = { baseValue: 1000, perCount: 1000, source: 'removalCount' as const };
    expect(resolveDynamicBp(G, '0', config)).toBe(1000);
  });

  it('should scale with removal count', () => {
    const G = createTestGameState({
      playerField: createTestField({
        removal: [createTestCard(), createTestCard(), createTestCard()],
      }),
    });
    const config = { baseValue: 1000, perCount: 1000, source: 'removalCount' as const };
    expect(resolveDynamicBp(G, '0', config)).toBe(4000);
  });

  it('should scale with sideline count', () => {
    const G = createTestGameState({
      playerField: createTestField({
        sidelined: [createTestCard(), createTestCard()],
      }),
    });
    const config = { baseValue: 2000, perCount: 500, source: 'sidelineCount' as const };
    expect(resolveDynamicBp(G, '0', config)).toBe(3000);
  });

  it('should scale with energy count', () => {
    const G = createTestGameState({
      playerField: createTestField({
        energyLine: [createTestCard(), createTestCard(), createTestCard(), createTestCard()],
      }),
    });
    const config = { baseValue: 0, perCount: 1000, source: 'energyCount' as const };
    expect(resolveDynamicBp(G, '0', config)).toBe(4000);
  });

  it('should scale with hand count', () => {
    const G = createTestGameState({
      playerField: createTestField({
        hand: [createTestCard()],
      }),
    });
    const config = { baseValue: 1000, perCount: 1000, source: 'handCount' as const };
    expect(resolveDynamicBp(G, '0', config)).toBe(2000);
  });

  it('should respect player ID symmetry', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        removal: [createTestCard(), createTestCard()],
      }),
      playerTwoField: createTestField({
        removal: [],
      }),
    });
    const config = { baseValue: 1000, perCount: 1000, source: 'removalCount' as const };
    // Player 0 should have 3000
    expect(resolveDynamicBp(G, '0', config)).toBe(3000);
    // Player 1 should have 1000
    expect(resolveDynamicBp(G, '1', config)).toBe(1000);
  });

  it('should scale with field count (all field cards)', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard()],
        energyLine: [createTestCard(), createTestCard()],
      }),
    });
    const config = { baseValue: 1000, perCount: 1000, source: 'fieldCount' as const };
    // 1 + 2 = 3 cards. 1000 + 3 * 1000 = 4000
    expect(resolveDynamicBp(G, '0', config)).toBe(4000);
  });

  it('should scale with field count and restrictions', () => {
    const matchingCard = createTestCard({ affinities: 'Ten Weapons' });
    const nonMatchingCard = createTestCard({ affinities: 'Other' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [matchingCard, nonMatchingCard],
        energyLine: [matchingCard, matchingCard],
      }),
    });
    const config = {
      baseValue: 0,
      perCount: 1000,
      source: 'fieldCount' as const,
      restrictions: { affinity: 'Ten Weapons' },
    };
    // 1 in front + 2 in energy = 3 matching cards. 0 + 3 * 1000 = 3000
    expect(resolveDynamicBp(G, '0', config)).toBe(3000);
  });

  it('should respect player ID symmetry with fieldCount', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard()],
        energyLine: [createTestCard()],
      }),
      playerTwoField: createTestField({
        frontLine: [createTestCard()],
        energyLine: [],
      }),
    });
    const config = { baseValue: 1000, perCount: 1000, source: 'fieldCount' as const };
    // Player 0: 2 cards -> 3000
    expect(resolveDynamicBp(G, '0', config)).toBe(3000);
    // Player 1: 1 card -> 2000
    expect(resolveDynamicBp(G, '1', config)).toBe(2000);
  });

  it('should count opponent field cards when restrictions target the opponent field', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard()],
        energyLine: [],
      }),
      playerTwoField: createTestField({
        frontLine: [
          createTestCard({
            abilities: [createTestAbility({ timing: 'onTrigger', triggerType: 'draw' })],
          }),
        ],
        energyLine: [
          createTestCard({
            abilities: [createTestAbility({ timing: 'onTrigger', triggerType: 'get' })],
          }),
          createTestCard(),
        ],
      }),
    });
    const config = {
      baseValue: 0,
      perCount: 1000,
      source: 'fieldCount' as const,
      restrictions: {
        targetField: 'opponent' as const,
        hasAnyTrigger: true,
      },
    };

    expect(resolveDynamicBp(G, '0', config)).toBe(2000);
  });

  it('should aggregate matching cards across field and sideline sources', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({ affinities: 'Sample Nation' }),
          createTestCard({ affinities: 'Sample Command' }),
        ],
        energyLine: [createTestCard({ affinities: 'Sample Nation' })],
        sidelined: [
          createTestCard({ affinities: 'Sample Nation' }),
          createTestCard({ affinities: 'Artificial Unit' }),
        ],
      }),
    });
    const config = {
      baseValue: 0,
      sources: [
        {
          source: 'zoneAggregate' as const,
          zone: 'field' as const,
          targetField: 'self' as const,
          perCount: 1000,
          restrictions: { affinity: 'Sample Nation' },
        },
        {
          source: 'zoneAggregate' as const,
          zone: 'sidelined' as const,
          targetField: 'self' as const,
          perCount: 1000,
          restrictions: { affinity: 'Sample Nation' },
        },
      ],
    };

    expect(resolveDynamicBp(G, '0', config)).toBe(3000);
  });

  it('should resolve sourceCurrentBp from the source card current BP', () => {
    const source = createTestCard({ gameCardId: 'source', power: 3000, tempBP: 1000 });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [source],
      }),
    });
    const config = { source: 'sourceCurrentBp' as const };

    expect(resolveDynamicBp(G, '0', config, 'source')).toBe(4000);
  });

  describe('Feature 4: highestFieldBp', () => {
    it('takes the highest current BP across both lines of the selected player', () => {
      const G = createTestGameState();
      G.playerTwoField.frontLine = [createTestCard({ power: 5000, tempBP: -2000 })];
      G.playerTwoField.energyLine = [createTestCard({ power: 4000, tempBP: 1500 })];
      expect(
        resolveDynamicBp(G, '0', {
          baseValue: 0,
          perCount: 1,
          source: 'highestFieldBp',
          restrictions: { targetField: 'opponent' },
        }),
      ).toBe(5500);
    });

    it('should return the highest BP on the field', () => {
      const G = createTestGameState();
      G.playerField.frontLine = [
        createTestCard({ power: 2000 }),
        createTestCard({ power: 4500 }),
        createTestCard({ power: 3000 }),
      ];

      const config = { baseValue: 0, perCount: 1, source: 'highestFieldBp' as const };
      expect(resolveDynamicBp(G, '0', config)).toBe(4500);
    });

    it('should respect restrictions when finding highest BP', () => {
      const G = createTestGameState();
      G.playerField.frontLine = [
        createTestCard({ power: 2000, affinities: 'Matching' }),
        createTestCard({ power: 4500, affinities: 'Other' }),
        createTestCard({ power: 3000, affinities: 'Matching' }),
      ];

      const config = {
        baseValue: 0,
        perCount: 1,
        source: 'highestFieldBp' as const,
        restrictions: { affinity: 'Matching' },
      };

      // Highest matching is 3000
      expect(resolveDynamicBp(G, '0', config)).toBe(3000);
    });

    it('should respect excludeSource when finding highest BP', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({ gameCardId: 'source', power: 5000 });
      G.playerField.frontLine = [sourceCard, createTestCard({ power: 4000 })];

      const config = {
        baseValue: 0,
        perCount: 1,
        source: 'highestFieldBp' as const,
        restrictions: { excludeSource: true },
      };

      // Source card (5000) should be excluded
      expect(resolveDynamicBp(G, '0', config, 'source')).toBe(4000);
    });

    it('should work symmetrically for Player 2', () => {
      const G = createTestGameState();
      G.playerTwoField.frontLine = [createTestCard({ power: 5500 })];

      const config = { baseValue: 0, perCount: 1, source: 'highestFieldBp' as const };
      expect(resolveDynamicBp(G, '1', config)).toBe(5500);
    });
  });
});
