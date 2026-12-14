import { describe, it, expect } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { triggerReasonHandler } from './triggerReason';
import { CardCondition } from '@core-types';
import { TriggerContext } from '../types';

describe('Condition: triggerReason', () => {
  it('should return true if value is fromHand and previousZone is hand', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'fromHand' };
    const context: TriggerContext = { playerId: '0', previousZone: 'hand' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(true);
  });

  it('should return false if value is fromHand and previousZone is not hand', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'fromHand' };
    const context: TriggerContext = { playerId: '0', previousZone: 'frontLine' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(false);
  });

  it('should return false if value is fromHand and context is missing', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'fromHand' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0');
    expect(result).toBe(false);
  });

  it('should return true if reason matches value (ability)', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'ability' };
    const context: TriggerContext = { playerId: '0', reason: 'ability' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(true);
  });

  it('should return true if value is ability and reason is cost for an ability', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'ability' };
    const context: TriggerContext = {
      playerId: '0',
      reason: 'cost',
      zoneChangeCause: {
        category: 'cost',
        kind: 'paidCost',
        sourceCardId: 'source-card',
      },
    };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(true);
  });

  it('should return true if reason matches value (cost)', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'cost' };
    const context: TriggerContext = { playerId: '0', reason: 'cost' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(true);
  });

  it('should return true if reason matches value (battle)', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'battle' };
    const context: TriggerContext = { playerId: '0', reason: 'battle' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(true);
  });

  it('should return true if value is any and a reason exists', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'any' };
    const context: TriggerContext = { playerId: '0', reason: 'ability' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(true);
  });

  it('should return false if reason does not match value', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'ability' };
    const context: TriggerContext = { playerId: '0', reason: 'battle' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(false);
  });

  it('should return false if reason is missing and value is not fromHand', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'triggerReason', value: 'ability' };
    const context: TriggerContext = { playerId: '0' };

    const result = triggerReasonHandler(G, condition, 'source-id', '0', context);
    expect(result).toBe(false);
  });
});
