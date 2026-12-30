import { embeddedTestCard } from '../test/builders';
import { describe, expect, it } from 'vitest';
import type { GameState } from '../../types/gameState/state';
import { GameTestDriver } from '../test';
import { getEffectiveEnergyGeneration } from '../effectResolver/queries/getEffectiveEnergyGeneration';
import { getPower } from '../effectResolver/queries/getPower';

function savedState() {
  const game = new GameTestDriver();
  game.addCard(
    { name: 'Legacy producer', power: 3000, energyGeneration: 1, color: 'red' },
    { id: 'legacy-producer', zone: 'energyLine' },
  );
  return game.G;
}

function resume(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state));
}

describe('legacy serialized attributes', () => {
  it.each([500, 1000, 0])('uses the saved BP total of %i exactly once', (total) => {
    const saved = savedState();
    const [producer] = saved.playerField.energyLine;
    producer.tempBP = total;
    producer.tempBPEffects = [
      { amount: 500, duration: 'untilStartOfNextTurn', sourcePlayerId: '0' },
    ];

    const state = resume(saved);
    const [card] = state.playerField.energyLine;
    const original = JSON.stringify(state);
    const power = getPower(card, state, '0');
    expect(power).toBe(3000 + total);
    expect(JSON.stringify(state)).toBe(original);
  });

  it('uses saved generation when the original definition and effect source are unavailable', () => {
    const saved = savedState();
    const [producer] = saved.playerField.energyLine;
    // Legacy permanent effects wrote directly to this field without recording the origin.
    embeddedTestCard(producer).energyGeneration = 3;
    producer.tempEnergyGeneration = 1;
    saved.fieldEffects.push({
      type: 'modifyEnergyGeneration',
      value: 2,
      targetRestrictions: { cardId: ['legacy-producer'] },
      sourceCardId: 'departed-source',
      playerId: '0',
      duration: 'untilStartOfNextTurn',
    });

    const state = resume(saved);
    const [card] = state.playerField.energyLine;
    const original = JSON.stringify(state);
    const generation = getEffectiveEnergyGeneration(state, card, '0');
    expect(generation).toBe(6);
    expect(JSON.stringify(state)).toBe(original);
  });
});
