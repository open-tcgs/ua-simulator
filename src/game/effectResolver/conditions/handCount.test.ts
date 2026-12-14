import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard } from '../../test/factories';
import { handCountHandler } from './handCount';
import { CardCondition } from '@core-types';
import { getPlayerField } from '../queries/getPlayerField';

describe('Condition: handCount', () => {
  it('should return true if hand count matches >= operator', () => {
    const G = createTestGameState();
    const playerField = getPlayerField(G, '0');
    playerField.hand = []; // Clear initial hand
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());

    const condition: CardCondition = { type: 'handCount', operator: '>=', value: 5 };
    const result = handCountHandler(G, condition, 'source-id', '0');
    expect(result).toBe(true);
  });

  it('should return true if hand count matches == operator for empty hand', () => {
    const G = createTestGameState();
    const playerField = getPlayerField(G, '0');
    playerField.hand = []; // Clear initial hand
    const condition: CardCondition = { type: 'handCount', operator: '==', value: 0 };
    const result = handCountHandler(G, condition, 'source-id', '0');
    expect(result).toBe(true);
  });

  it('should return false if hand count does not match >= operator', () => {
    const G = createTestGameState();
    const playerField = getPlayerField(G, '0');
    playerField.hand = []; // Clear initial hand
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());

    const condition: CardCondition = { type: 'handCount', operator: '>=', value: 5 };
    const result = handCountHandler(G, condition, 'source-id', '0');
    expect(result).toBe(false);
  });

  it('should return true if hand count matches <= operator', () => {
    const G = createTestGameState();
    const playerField = getPlayerField(G, '0');
    playerField.hand = []; // Clear initial hand
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());

    const condition: CardCondition = { type: 'handCount', operator: '<=', value: 3 };
    const result = handCountHandler(G, condition, 'source-id', '0');
    expect(result).toBe(true);
  });

  it.each([
    [1, 2, undefined, true],
    [1, 2, -2, false],
    [1, 3, -2, true],
    [0, 1, -2, false],
    [0, 2, -2, true],
  ] as const)(
    'compares controller hand %i with opponent hand %i and offset %s',
    (own, opponent, offset, expected) => {
      const G = createTestGameState();
      getPlayerField(G, '0').hand = Array.from({ length: opponent }, () => createTestCard());
      getPlayerField(G, '1').hand = Array.from({ length: own }, () => createTestCard());
      const condition: CardCondition = {
        type: 'handCount',
        operator: '<=',
        value: 'opponent',
        offset,
      };
      expect(handCountHandler(G, condition, 'source-id', '1')).toBe(expected);
    },
  );

  it('should correctly check Player 2 hand count (symmetry)', () => {
    const G = createTestGameState();
    const playerField = getPlayerField(G, '1');
    playerField.hand = []; // Clear initial hand
    playerField.hand.push(createTestCard());
    playerField.hand.push(createTestCard());

    const condition: CardCondition = { type: 'handCount', operator: '==', value: 2 };
    const result = handCountHandler(G, condition, 'source-id', '1');
    expect(result).toBe(true);
  });
});
