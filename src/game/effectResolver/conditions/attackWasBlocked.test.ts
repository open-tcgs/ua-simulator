import { describe, expect, it } from 'vitest';
import { CONDITION_REGISTRY } from './index';
import type { ConditionBranch } from './types';
import {
  createTestCombatState,
  createTestGameState,
  createTestTriggerContext,
} from '../../test/factories';

const condition: ConditionBranch<'attackWasBlocked'> = {
  type: 'attackWasBlocked',
};

describe('attackWasBlocked condition handler', () => {
  const sourceCardId = 'attacker-card';

  it('returns true for a blocked ordinary attack by the source card', () => {
    const G = createTestGameState();
    G.combatState = createTestCombatState({
      attackType: 'life',
      attackerCardId: sourceCardId,
      blockerCardId: 'blocker-card',
    });
    const context = createTestTriggerContext({
      attackerCardId: sourceCardId,
      blockerCardId: 'blocker-card',
    });

    expect(CONDITION_REGISTRY.attackWasBlocked(G, condition, sourceCardId, '0', context)).toBe(
      true,
    );
  });

  it('returns false for a Snipe attack even when blockerCardId stores the Snipe target', () => {
    const G = createTestGameState();
    G.combatState = createTestCombatState({
      attackType: 'snipe',
      attackerCardId: sourceCardId,
      snipeTargetCardId: 'snipe-target',
      blockerCardId: 'snipe-target',
    });
    const context = createTestTriggerContext({
      attackerCardId: sourceCardId,
      blockerCardId: 'snipe-target',
    });

    expect(CONDITION_REGISTRY.attackWasBlocked(G, condition, sourceCardId, '0', context)).toBe(
      false,
    );
  });

  it('returns false when no blockerCardId is present', () => {
    const G = createTestGameState();
    G.combatState = createTestCombatState({
      attackType: 'life',
      attackerCardId: sourceCardId,
    });
    const context = createTestTriggerContext({
      attackerCardId: sourceCardId,
    });

    expect(CONDITION_REGISTRY.attackWasBlocked(G, condition, sourceCardId, '0', context)).toBe(
      false,
    );
  });

  it('returns false when another card was the attacker', () => {
    const G = createTestGameState();
    G.combatState = createTestCombatState({
      attackType: 'life',
      attackerCardId: 'other-attacker',
      blockerCardId: 'blocker-card',
    });
    const context = createTestTriggerContext({
      attackerCardId: 'other-attacker',
      blockerCardId: 'blocker-card',
    });

    expect(CONDITION_REGISTRY.attackWasBlocked(G, condition, sourceCardId, '0', context)).toBe(
      false,
    );
  });
});
