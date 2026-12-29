import { INVALID_MOVE } from 'boardgame.io/core';
import { expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { moves } from './main';

it.each([
  ['main', 'attack', 'frontLine'],
  ['main', 'snipeAttack', 'frontLine'],
  ['combat', 'attack', 'frontLine'],
  ['combat', 'snipeAttack', 'frontLine'],
  ['combat', 'attack', 'energyLine'],
] as const)(
  '%s rejects %s from a resting character on the %s until readied',
  (stage, move, zone) => {
    const G = createTestGameState({ stage });
    const attacker = createTestCard({
      gameCardId: 'attacker',
      restForDuration: 1,
      keywords: {
        snipe: { name: 'snipe', value: 1 },
        attackFromEnergyLine: { name: 'attackFromEnergyLine', value: 1 },
      },
    });
    G.playerField[zone] = [attacker];
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'target' })];
    const before = structuredClone(G.combatState);

    expect(moves[move](G, 0, '0', [], zone)).toBe(INVALID_MOVE);
    expect(G.stage).toBe(stage);
    expect(G.combatState).toEqual(before);
    expect(G.turnHistory.events).toEqual([]);

    attacker.restForDuration = 0;
    expect(moves[move](G, 0, '0', [], zone)).not.toBe(INVALID_MOVE);
  },
);
