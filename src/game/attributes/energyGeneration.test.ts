import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { expect, it } from 'vitest';
import type { GameState } from '../../types/gameState/state';
import { calculateAvailableEnergy } from '../effectResolver/mutators/updateEnergyAvailable';
import { getEffectiveEnergyGeneration } from '../effectResolver/queries/getEffectiveEnergyGeneration';
import { createTestAbility, createTestCard, createTestGameState } from '../test/factories';

it('retains saved generation and combines independently scoped gains before resource aggregation', () => {
  const saved = createTestGameState();
  saved.playerField.energyLine = [
    createTestCard({
      gameCardId: 'legacy-red',
      color: 'red',
      energyGeneration: 3,
      tempEnergyGeneration: 1,
      abilities: [
        createTestAbility({
          id: 'live-generation',
          timing: 'continuous',
          actions: [{ type: 'gainEnergyGeneration', target: 'self', amount: 2 }],
        }),
      ],
    }),
    createTestCard({ gameCardId: 'blue', color: 'blue', energyGeneration: 1 }),
  ];
  saved.fieldEffects = [
    {
      type: 'modifyEnergyGeneration',
      value: 2,
      sourceCardId: 'departed',
      playerId: '0',
      duration: 'untilStartOfNextTurn',
      targetRestrictions: { cardId: ['legacy-red'] },
    },
    {
      type: 'energyGenerationMultiplier',
      multiplier: 2,
      sourceCardId: 'multiplier',
      playerId: '0',
      duration: 'turn',
    },
  ];

  const G: GameState = JSON.parse(JSON.stringify(saved));
  const [red] = G.playerField.energyLine;
  expect(getEffectiveEnergyGeneration(G, red, '0')).toBe(8);
  expect(calculateAvailableEnergy(G, G.playerField, '0', 'red')).toBe(16);
  expect(calculateAvailableEnergy(G, G.playerField, '0', 'blue')).toBe(2);
  red.abilitiesSuppressed = true;
  expect(getEffectiveEnergyGeneration(G, red, '0')).toBe(6);
  expect(calculateAvailableEnergy(G, G.playerField, '0', 'red')).toBe(12);
  expect(resolveCardDefinition(red).energyGeneration).toBe(3);
});
