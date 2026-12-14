import { describe, it, expect } from 'vitest';
import { isProtectedFromAction } from './isProtectedFromAction';
import { createTestCard, createTestGameState } from '../../test/factories';
import { ProtectionRule } from '@core-types';

function actionRule(
  action: string,
  sourceOwner: 'opponent' | 'self' | 'any' = 'opponent',
): ProtectionRule {
  return { actions: [action], sourceOwner, enforcement: { mode: 'block' } } as ProtectionRule;
}

function createTargetWithProtection(protection: ProtectionRule[]) {
  return createTestCard({
    gameCardId: 'target',
    abilities: [
      {
        id: 'test-protection',
        timing: 'continuous',
        passive: true,
        protection,
        actions: [],
      },
    ],
  });
}

describe('isProtectedFromAction', () => {
  it('should return false if card has no protection', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target' });

    expect(isProtectedFromAction(G, target, 'switchState', '1')).toBe(false);
  });

  it('should block opponent switchState if protected', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([actionRule('switchState', 'opponent')]);

    // Target is on P0 field, P1 is executor
    G.playerField.frontLine[0] = target;
    expect(isProtectedFromAction(G, target, 'switchState', '1')).toBe(true);
  });

  it('should NOT block own switchState if protected against opponent', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([actionRule('switchState', 'opponent')]);

    // Target is on P0 field, P0 is executor
    G.playerField.frontLine[0] = target;
    expect(isProtectedFromAction(G, target, 'switchState', '0')).toBe(false);
  });

  it('should block any moveToZone if protected with sourceOwner: any', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([actionRule('moveToZone', 'any')]);

    G.playerField.frontLine[0] = target;
    expect(isProtectedFromAction(G, target, 'moveToZone', '0')).toBe(true);
    expect(isProtectedFromAction(G, target, 'moveToZone', '1')).toBe(true);
  });

  it('should block sideline if specifically protected', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([actionRule('sideline', 'opponent')]);

    G.playerField.frontLine[0] = target;
    expect(isProtectedFromAction(G, target, 'sideline', '1')).toBe(true);
  });

  it('should NOT block sideline if only switchState is protected', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([actionRule('switchState', 'opponent')]);

    G.playerField.frontLine[0] = target;
    expect(isProtectedFromAction(G, target, 'sideline', '1')).toBe(false);
  });

  it('should NOT block BP reduction (it is not a monitored actionType)', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([actionRule('sideline', 'opponent')]);

    G.playerField.frontLine[0] = target;
    // modifyBP is not blocked by sideline protection
    expect(isProtectedFromAction(G, target, 'modifyBP', '1')).toBe(false);
  });

  it('should work symmetrically for Player 2', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([actionRule('switchState', 'opponent')]);

    // Target is on P1 field, P0 is executor
    G.playerTwoField.frontLine[0] = target;
    expect(isProtectedFromAction(G, target, 'switchState', '0')).toBe(true);
  });
});
