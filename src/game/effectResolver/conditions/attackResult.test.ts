import { describe, expect, it } from 'vitest';
import { CONDITION_REGISTRY } from './index';
import type { ConditionBranch } from './types';
import { createTestGameState, createTestTriggerContext } from '../../test/factories';

const attackResult = (value?: string): ConditionBranch<'attackResult'> => ({
  type: 'attackResult',
  ...(value === undefined ? {} : { value }),
});

describe('attackResult legacy condition (#850)', () => {
  const sourceCardId = 'attacker';
  const handler = CONDITION_REGISTRY.attackResult;

  it('matches blocked only when the source attacker was blocked', () => {
    const G = createTestGameState();
    const blocked = createTestTriggerContext({
      attackerCardId: sourceCardId,
      blockerCardId: 'blocker',
      battleResult: 'win',
    });
    const unblocked = createTestTriggerContext({
      attackerCardId: sourceCardId,
      battleResult: 'notBlocked',
    });

    expect(handler(G, attackResult('blocked'), sourceCardId, '0', blocked)).toBe(true);
    expect(handler(G, attackResult('blocked'), sourceCardId, '0', unblocked)).toBe(false);
    expect(handler(G, attackResult('blocked'), 'other-card', '0', blocked)).toBe(false);
  });

  it('delegates notBlocked, win, and loss to battleResult', () => {
    const G = createTestGameState();
    const unblocked = createTestTriggerContext({
      attackerCardId: sourceCardId,
      battleResult: 'notBlocked',
    });
    const won = createTestTriggerContext({
      attackerCardId: sourceCardId,
      blockerCardId: 'blocker',
      battleResult: 'win',
    });

    expect(handler(G, attackResult('notBlocked'), sourceCardId, '0', unblocked)).toBe(true);
    expect(handler(G, attackResult('notBlocked'), sourceCardId, '0', won)).toBe(false);
    expect(handler(G, attackResult('win'), sourceCardId, '0', won)).toBe(true);
    expect(handler(G, attackResult('loss'), sourceCardId, '0', won)).toBe(false);
  });

  it('fails closed for unknown or missing values instead of always passing', () => {
    const G = createTestGameState();
    const context = createTestTriggerContext({ attackerCardId: sourceCardId });

    expect(handler(G, attackResult(), sourceCardId, '0', context)).toBe(false);
    expect(handler(G, attackResult('sometimes'), sourceCardId, '0', context)).toBe(false);
  });
});
