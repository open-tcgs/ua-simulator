import { describe, it, expect } from 'vitest';
import { canPlayCard } from './effectResolver';
import { getPlayerField } from './effectResolver';
import { createTestCard } from './test/factories';
import { Card } from '../types';
import { createTestGameState } from './test/factories';

describe('Energy Reduction - Aura Logic', () => {
  it('should reduce the required energy of matching cards in hand', () => {
    const G = createTestGameState();
    const playerId = '0';
    const field = getPlayerField(G, playerId);

    // 1. Create the source card with the reduction aura
    const auraCard: Card = {
      ...createTestCard({ color: 'green' }),
      gameCardId: 'aura-source',
      name: 'Archer (Aura)',
      abilities: [
        {
          id: 'sampleWorld-reduction-passive',
          timing: 'duringYourTurn',
          description:
            '[Front Line] Reduce the required energy of all [SampleFK] affinity cards with 6 or more base required energy in your hand by 1.',
          conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
          actions: [
            {
              type: 'reduceRequiredEnergy',
              amount: 1,
              restrictions: {
                affinity: 'SampleFK',
                energyMin: 6,
              },
            },
          ],
        },
      ],
    };

    // 2. Create the target card in hand
    const targetCard: Card = {
      ...createTestCard({ color: 'green' }),
      gameCardId: 'sampleWorld-target',
      name: 'SampleBI',
      affinities: '[SampleFK]',
      requiredEnergy: 6,
      apCost: 1,
    };

    field.frontLine = [auraCard];
    field.energyLine = [
      createTestCard({
        ...createTestCard({ color: 'green' }),
        gameCardId: 'energy-line',
        name: 'Energy Line',
        affinities: '[SampleFK]',
        energyGeneration: 5,
      }),
    ];
    field.hand = [targetCard];
    field.energyAvailable = 5; // Less than 6, normally can't play
    field.apAvailable = 1;

    // Verify reduction is active
    expect(canPlayCard(G, field, targetCard, playerId)).toBe(true);
  });

  it('should NOT reduce energy if restrictions (affinity) do not match', () => {
    const G = createTestGameState();
    const playerId = '0';
    const field = getPlayerField(G, playerId);

    const auraCard: Card = {
      ...createTestCard({ color: 'green' }),
      gameCardId: 'aura-source',
      abilities: [
        {
          id: 'sampleWorld-reduction-passive',
          timing: 'duringYourTurn',
          actions: [
            {
              type: 'reduceRequiredEnergy',
              amount: 1,
              restrictions: { affinity: 'SampleFK', energyMin: 6 },
            },
          ],
        },
      ],
    };

    const wrongAffinityCard: Card = {
      ...createTestCard({ color: 'green' }),
      gameCardId: 'non-sampleWorld',
      affinities: '[WORLDB]',
      requiredEnergy: 6,
      apCost: 1,
    };

    field.frontLine = [auraCard];
    field.hand = [wrongAffinityCard];
    field.energyAvailable = 5;

    expect(canPlayCard(G, field, wrongAffinityCard, playerId)).toBe(false);
  });

  it('should NOT reduce energy if energyMin requirement is not met', () => {
    const G = createTestGameState();
    const playerId = '0';
    const field = getPlayerField(G, playerId);

    const auraCard: Card = {
      ...createTestCard({ color: 'green' }),
      gameCardId: 'aura-source',
      abilities: [
        {
          id: 'sampleWorld-reduction-passive',
          timing: 'duringYourTurn',
          actions: [
            {
              type: 'reduceRequiredEnergy',
              amount: 1,
              restrictions: { affinity: 'SampleFK', energyMin: 6 },
            },
          ],
        },
      ],
    };

    const lowEnergyCard: Card = {
      ...createTestCard({ color: 'green' }),
      gameCardId: 'low-energy',
      affinities: '[SampleFK]',
      requiredEnergy: 5,
      apCost: 1,
    };

    field.frontLine = [auraCard];
    field.hand = [lowEnergyCard];
    field.energyAvailable = 4;

    expect(canPlayCard(G, field, lowEnergyCard, playerId)).toBe(false);
  });
});
