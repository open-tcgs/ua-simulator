import { describe, it, expect } from 'vitest';
import { battleResultHandler } from './battleResult';
import type { ConditionBranch } from './types';
import {
  createTestGameState,
  createTestTriggerContext,
  createTestGameEvent,
} from '../../test/factories';

const battleResultCondition = (value: string): ConditionBranch<'battleResult'> => ({
  type: 'battleResult',
  value,
});

describe('battleResultHandler', () => {
  const sourceCardId = 'source-card';
  const opponentCardId = 'opponent-card';

  describe('Context based result', () => {
    it('should return true if attacker result matches condition', () => {
      const G = createTestGameState();
      const condition = battleResultCondition('win');
      const context = createTestTriggerContext({
        battleResult: 'win',
        attackerCardId: sourceCardId,
      });

      expect(battleResultHandler(G, condition, sourceCardId, '0', context)).toBe(true);
    });

    it('should return false if attacker result does not match condition', () => {
      const G = createTestGameState();
      const condition = battleResultCondition('win');
      const context = createTestTriggerContext({
        battleResult: 'loss',
        attackerCardId: sourceCardId,
      });

      expect(battleResultHandler(G, condition, sourceCardId, '0', context)).toBe(false);
    });

    it('should return true for blocker if inverted result matches (attacker loss -> blocker win)', () => {
      const G = createTestGameState();
      const condition = battleResultCondition('win');
      const context = createTestTriggerContext({
        battleResult: 'loss',
        attackerCardId: opponentCardId,
        blockerCardId: sourceCardId,
      });

      expect(battleResultHandler(G, condition, sourceCardId, '0', context)).toBe(true);
    });

    it('should return true for blocker if inverted result matches (attacker win -> blocker loss)', () => {
      const G = createTestGameState();
      const condition = battleResultCondition('loss');
      const context = createTestTriggerContext({
        battleResult: 'win',
        attackerCardId: opponentCardId,
        blockerCardId: sourceCardId,
      });

      expect(battleResultHandler(G, condition, sourceCardId, '0', context)).toBe(true);
    });

    it('should maintain notBlocked for both sides', () => {
      const G = createTestGameState();
      const condition = battleResultCondition('notBlocked');
      const context = createTestTriggerContext({
        battleResult: 'notBlocked',
        attackerCardId: sourceCardId,
      });

      expect(battleResultHandler(G, condition, sourceCardId, '0', context)).toBe(true);
    });
  });

  describe('Turn history based fallback', () => {
    it('should find result in turn history if context is missing', () => {
      const G = createTestGameState();
      G.turnHistory.events.push(
        createTestGameEvent({
          type: 'battleResolved',
          result: 'win',
          attackerId: sourceCardId,
          playerId: '0',
        }),
      );
      const condition = battleResultCondition('win');

      expect(battleResultHandler(G, condition, sourceCardId, '0')).toBe(true);
    });

    it('should respect blocker inversion in turn history', () => {
      const G = createTestGameState();
      G.turnHistory.events.push(
        createTestGameEvent({
          type: 'battleResolved',
          result: 'win',
          attackerId: opponentCardId,
          blockerId: sourceCardId,
          playerId: '1',
        }),
      );
      const condition = battleResultCondition('loss');

      expect(battleResultHandler(G, condition, sourceCardId, '0')).toBe(true);
    });

    it('should return false if no battle events found', () => {
      const G = createTestGameState();
      const condition = battleResultCondition('win');

      expect(battleResultHandler(G, condition, sourceCardId, '0')).toBe(false);
    });

    it('should find the most recent battle event', () => {
      const G = createTestGameState();
      G.turnHistory.events.push(
        createTestGameEvent({
          type: 'battleResolved',
          result: 'win',
          attackerId: sourceCardId,
          playerId: '0',
        }),
      );
      G.turnHistory.events.push(
        createTestGameEvent({
          type: 'battleResolved',
          result: 'loss',
          attackerId: sourceCardId,
          playerId: '0',
        }),
      );
      const condition = battleResultCondition('loss');

      expect(battleResultHandler(G, condition, sourceCardId, '0')).toBe(true);
    });
  });

  it('should work symmetrically for Player 2', () => {
    const G = createTestGameState();
    const condition = battleResultCondition('win');
    const context = createTestTriggerContext({ battleResult: 'win', attackerCardId: sourceCardId });

    expect(battleResultHandler(G, condition, sourceCardId, '1', context)).toBe(true);
  });
});
