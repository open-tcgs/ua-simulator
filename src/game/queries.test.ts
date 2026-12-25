import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from './test/factories';
import { canAutomaticallyReadyCard, canReadyCard } from './queries';

describe('@ua/engine/queries read-only guarantees', () => {
  it('does not mutate G.fieldEffects when expired ready restrictions are present', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target-card' });
    G.playerTwoField.frontLine = [target];
    const expiredEffect = {
      type: 'stateChangeRestriction' as const,
      restrictionKind: 'preventReady' as const,
      sourceCardId: 'missing-source',
      playerId: '0',
      targetCardId: target.gameCardId,
      targetOwner: '1',
      fromState: 'resting' as const,
      toState: 'active' as const,
      duringPhases: ['start' as const, 'end' as const],
      duration: 'whileSourceOnField' as const,
    };
    G.fieldEffects = [expiredEffect];
    const originalEffects = G.fieldEffects;

    expect(canReadyCard(G, target, '1')).toBe(true);
    expect(canAutomaticallyReadyCard(G, target, '1', 'start')).toBe(true);
    expect(G.fieldEffects).toBe(originalEffects);
    expect(G.fieldEffects).toEqual([expiredEffect]);
  });
});
