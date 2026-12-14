import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { describe, it, expect } from 'vitest';
import { executeActions } from '../effectResolver';
import { createTestCard, createTestGameState } from '../test/factories';

describe('BP Reduction Sidelining', () => {
  it('should NOT sideline a card if BP remains above 0', () => {
    const G = createTestGameState();
    const card = createTestCard({ power: 5000, gameCardId: 'target-1' });
    G.playerField.frontLine = [card];

    executeActions(
      G,
      [{ type: 'modifyBP', target: 'choice', amount: -4000, chosenTargets: ['target-1'] }],
      'source-1',
      '0',
    );

    expect(G.playerField.frontLine.length).toBe(1);
    expect(resolvedBpDelta(G, G.playerField.frontLine[0])).toBe(-4000);
    expect(G.playerField.sidelined.length).toBe(0);
  });

  it('should sideline a card if BP is reduced to exactly 0', () => {
    const G = createTestGameState();
    const card = createTestCard({ power: 5000, gameCardId: 'target-1' });
    G.playerField.frontLine = [card];

    executeActions(
      G,
      [{ type: 'modifyBP', target: 'choice', amount: -5000, chosenTargets: ['target-1'] }],
      'source-1',
      '0',
    );

    expect(G.playerField.frontLine.length).toBe(0);
    expect(G.playerField.sidelined.length).toBe(1);
    expect(G.playerField.sidelined[0].gameCardId).toBe('target-1');
    expect(resolvedBpDelta(G, G.playerField.sidelined[0])).toBe(0);
  });

  it('should sideline a card if BP is reduced to below 0', () => {
    const G = createTestGameState();
    const card = createTestCard({ power: 5000, gameCardId: 'target-1' });
    G.playerField.frontLine = [card];

    executeActions(
      G,
      [{ type: 'modifyBP', target: 'choice', amount: -6000, chosenTargets: ['target-1'] }],
      'source-1',
      '0',
    );

    expect(G.playerField.frontLine.length).toBe(0);
    expect(G.playerField.sidelined.length).toBe(1);
    expect(G.playerField.sidelined[0].gameCardId).toBe('target-1');
    expect(resolvedBpDelta(G, G.playerField.sidelined[0])).toBe(0);
  });

  it('should sideline multiple cards if their BP is reduced to 0 or less', () => {
    const G = createTestGameState();
    const card1 = createTestCard({ power: 3000, gameCardId: 'target-1' });
    const card2 = createTestCard({ power: 4000, gameCardId: 'target-2' });
    G.playerField.frontLine = [card1, card2];

    executeActions(
      G,
      [
        {
          type: 'modifyBP',
          target: 'choice',
          amount: -4000,
          chosenTargets: ['target-1', 'target-2'],
        },
      ],
      'source-1',
      '0',
    );

    expect(G.playerField.frontLine.length).toBe(0);
    expect(G.playerField.sidelined.length).toBe(2);
  });

  it('should clear tempBP when a card is sidelined by modifyBP action', () => {
    const G = createTestGameState();
    const card = createTestCard({ power: 1500, gameCardId: 'target-1' });
    G.playerField.frontLine = [card];

    // Player 1 plays a card that reduces BP by 1500
    executeActions(
      G,
      [{ type: 'modifyBP', target: 'choice', amount: -1500, chosenTargets: ['target-1'] }],
      'source-1',
      '0',
    );

    expect(G.playerField.frontLine.length).toBe(0);
    expect(G.playerField.sidelined.length).toBe(1);
    expect(G.playerField.sidelined[0].gameCardId).toBe('target-1');

    // This is what the user says is NOT happening
    expect(G.playerField.sidelined[0].tempBP || 0).toBe(0);
  });
});
