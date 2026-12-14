import { GameState, CardCondition } from '@core-types';
import { describe, it, expect } from 'vitest';
import { checkCondition } from './checkCondition';
import {
  createTestCard,
  createTestField,
  createTestGameState,
  createTestTurnHistory,
} from '../../test/factories';

describe('checkCondition', () => {
  it('should return true if no condition provided', () => {
    expect(checkCondition({} as GameState, undefined, '', '0')).toBe(true);
  });

  it('sidelineCount should work with operator', () => {
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [createTestCard(), createTestCard()] }),
      playerTwoField: createTestField({ sidelined: [] }),
      playerId: '0',
    });
    const condition: CardCondition = { type: 'sidelineCount', operator: '>=', value: 2 };
    expect(checkCondition(G, condition, '', '0')).toBe(true);
  });

  it('historyCheck sidelinedThisTurn should work', () => {
    const G = createTestGameState({
      turnHistory: createTestTurnHistory({ sidelinedThisTurn: true }),
      playerField: createTestField({ sidelined: [] }),
      playerTwoField: createTestField({ sidelined: [] }),
      playerId: '0',
    });
    const condition: CardCondition = { type: 'historyCheck', value: 'sidelinedThisTurn' };
    expect(checkCondition(G, condition, '', '0')).toBe(true);
  });

  it('isRaided should check card property', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard({ gameCardId: 'source', isRaided: true })],
        energyLine: [],
        hand: [],
        deck: [],
        sidelined: [],
        removal: [],
        life: [],
      }),
      playerId: '0',
    });
    const condition: CardCondition = { type: 'isRaided' };
    expect(checkCondition(G, condition, 'source', '0')).toBe(true);
  });

  it('isRaided should default to current card property when checkProperty is omitted', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard({ gameCardId: 'source', isRaided: false, raidedCard: 'base' })],
        energyLine: [],
        hand: [],
        deck: [],
        sidelined: [],
        removal: [],
        life: [],
      }),
      playerId: '0',
    });
    const condition: CardCondition = { type: 'isRaided' };
    expect(checkCondition(G, condition, 'source', '0')).toBe(true);
  });

  it('isRaided can check movement previous-state raid context', () => {
    const G = createTestGameState({
      playerField: createTestField({
        sidelined: [createTestCard({ gameCardId: 'source', isRaided: false })],
        frontLine: [],
        energyLine: [],
        hand: [],
        deck: [],
        removal: [],
        life: [],
      }),
      playerId: '0',
    });
    const condition: CardCondition = {
      type: 'isRaided',
      checkProperty: 'triggeringCardPreviousState',
    };

    expect(
      checkCondition(G, condition, 'source', '0', {
        playerId: '0',
        triggeringCardPreviousState: { isRaided: true },
      }),
    ).toBe(true);
  });

  it('isRaided previous-state check fails without movement context unless checking for false', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard({ gameCardId: 'source', isRaided: true })],
        energyLine: [],
        hand: [],
        deck: [],
        sidelined: [],
        removal: [],
        life: [],
      }),
      playerId: '0',
    });
    const condition: CardCondition = {
      type: 'isRaided',
      checkProperty: 'triggeringCardPreviousState',
    };
    const falseCondition: CardCondition = {
      type: 'isRaided',
      value: false,
      checkProperty: 'triggeringCardPreviousState',
    };

    expect(checkCondition(G, condition, 'source', '0')).toBe(false);
    expect(checkCondition(G, falseCondition, 'source', '0')).toBe(true);
  });
});
