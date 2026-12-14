import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';
import { playCardLogic } from './playCardLogic';

describe('normal-play event phase', () => {
  it.each([
    ['main', 'main', 'character'],
    ['combat', 'attack', 'character'],
    ['main', 'main', 'event'],
    ['combat', 'attack', 'event'],
  ] as const)('captures %s phase for a %s-phase %s play', (stage, phase, type) => {
    const card = createTestCard({
      gameCardId: 'phase-play',
      type,
      abilities: [
        createTestAbility({
          id: 'phase-bound-draw',
          timing: 'onPlayed',
          optional: true,
          conditions: [{ type: 'triggerPhase', value: phase }],
          actions: [{ type: 'draw', count: 1 }],
        }),
      ],
    });
    const G = createTestGameState({ stage, playerId: '0', playerTwoId: '1' });
    G.playerField.hand = [card];
    G.playerField.frontLine = [];
    playCardLogic(G, '0', card.gameCardId, 'frontLine');
    expect(G.pendingAbilities).toContainEqual(
      expect.objectContaining({
        sourceCardId: card.gameCardId,
        context: expect.objectContaining({ phase, previousZone: 'hand' }),
      }),
    );
  });
});
