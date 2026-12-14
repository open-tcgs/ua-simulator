import { Card } from '@core-types';
import { createTestCard } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { moveCard } from '../effectResolver';
import { createTestGameState } from '../test/factories';

function setupTest() {
  const G = createTestGameState();
  return { G };
}

describe('onLeavesField Timing', () => {
  it('should trigger when a card moves from front line to sidelined', () => {
    const { G } = setupTest();
    const card: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'test-card',
      abilities: [
        {
          id: 'test-leaves-field',
          timing: 'onLeavesField',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    };

    G.playerField.frontLine = [card];

    moveCard(G, 'test-card', 'sidelined', undefined, undefined, 'ability');

    // Verification: Ability should have been triggered
    // Since it's a non-interactive action (draw), it should resolve immediately if no cost/condition
    // Wait, triggerAbilities adds to pendingAbilities. If it's a trigger, it might need to be resolved.
    // In effectResolver.test.ts, they sometimes check pendingAbilities or result.

    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toBe('test-leaves-field');
    expect(G.pendingAbilities[0].context?.reason).toBe('ability');
    expect(G.pendingAbilities[0].context?.zoneChangeCause).toMatchObject({
      category: 'ability',
      kind: 'directSideline',
    });
  });

  it('should trigger when a card moves from energy line to hand', () => {
    const { G } = setupTest();
    const card: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'test-card',
      abilities: [
        {
          id: 'test-leaves-field',
          timing: 'onLeavesField',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    };

    G.playerField.energyLine = [card];
    moveCard(G, 'test-card', 'hand', undefined, undefined, 'battle');

    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].context?.reason).toBe('battle');
    expect(G.pendingAbilities[0].context?.zoneChangeCause).toMatchObject({
      category: 'battle',
    });
  });

  it('should NOT trigger when a card moves from energy line to front line', () => {
    const { G } = setupTest();
    const card: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'test-card',
      abilities: [
        {
          id: 'test-leaves-field',
          timing: 'onLeavesField',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    };

    G.playerField.energyLine = [card];
    moveCard(G, 'test-card', 'frontLine');

    expect(G.pendingAbilities.length).toBe(0);
  });

  it('should filter by triggerReason condition', () => {
    const { G } = setupTest();
    const card: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'test-card',
      abilities: [
        {
          id: 'test-only-battle',
          timing: 'onLeavesField',
          conditions: [{ type: 'triggerReason', value: 'battle' }],
          actions: [{ type: 'draw', count: 1 }],
        },
        {
          id: 'test-only-ability',
          timing: 'onLeavesField',
          conditions: [{ type: 'triggerReason', value: 'ability' }],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    };

    G.playerField.frontLine = [card];

    // Case 1: Sidelined by ability
    moveCard(G, 'test-card', 'sidelined', undefined, undefined, 'ability');
    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toBe('test-only-ability');

    G.pendingAbilities = [];

    // Case 2: Sidelined by battle
    // We need to put it back first
    const cardInSidelined = G.playerField.sidelined.pop();
    G.playerField.frontLine = [cardInSidelined!];

    moveCard(G, 'test-card', 'sidelined', undefined, undefined, 'battle');
    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toBe('test-only-battle');
  });

  it('should allow precise zoneChangeCause filtering', () => {
    const { G } = setupTest();
    const card: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'test-card',
      abilities: [
        {
          id: 'test-direct-sideline-only',
          timing: 'onLeavesField',
          conditions: [
            { type: 'zoneChangeCause', value: { category: 'ability', kind: 'directSideline' } },
          ],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    };

    G.playerField.frontLine = [card];

    moveCard(G, 'test-card', 'sidelined', undefined, undefined, {
      category: 'rule',
      kind: 'bpReductionToZero',
    });
    expect(G.pendingAbilities.length).toBe(0);

    G.playerField.frontLine = [G.playerField.sidelined.pop()!];

    moveCard(G, 'test-card', 'sidelined', undefined, undefined, 'ability');
    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toBe('test-direct-sideline-only');
  });
});
