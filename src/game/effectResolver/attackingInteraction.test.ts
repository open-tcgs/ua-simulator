import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { Card, Stage } from '@core-types';
import { createTestCard } from '../test/factories';
import { describe, it, expect, vi } from 'vitest';
import { triggerAbilities, resolveEffect } from '../effectResolver';
import { createTestGameState } from '../test/factories';
import { handleResolutionResult } from '../stages/ability.utils';
import { resolvePendingAbilityQueue } from '../effectResolver';
import { createTestCtx, createTestEvents } from '../test/factories';

function setupEffectTest() {
  const G = createTestGameState();
  const events = createTestEvents();
  const originalSetStage = events.setStage;
  events.setStage = vi.fn((stage: string) => {
    G.stage = stage as Stage;
    originalSetStage(stage);
  });
  const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'] });
  return { G, events, ctx };
}

describe('Attacking Interaction Support - Verification', () => {
  it('should transition to target stage for restricted discard cost', () => {
    const { G, events, ctx } = setupEffectTest();

    const attacker: Card = {
      ...createTestCard({ color: 'purple' }),
      gameCardId: 'attacker',
      abilities: [
        {
          id: 'test-discard-restriction',
          timing: 'onAttack',
          description: 'When attacking discard a character, reduce front line BP by 1000',
          cost: {
            discardRestrictions: { type: 'character' },
          },
          actions: [{ type: 'modifyBP', target: 'frontLine', amount: -1000 }],
        },
      ],
    };

    const eventCard = {
      ...createTestCard({ color: 'purple' }),
      gameCardId: 'hand-event',
      type: 'event' as const,
    };
    const charCard = {
      ...createTestCard({ color: 'purple' }),
      gameCardId: 'hand-char',
      type: 'character' as const,
    };
    G.playerField.hand = [charCard, eventCard];
    G.playerField.frontLine = [attacker];

    // Trigger onAttack
    triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: 'attacker' });

    // Should be queued in pendingAbilities
    expect(G.pendingAbilities.length).toBe(1);

    // Process resolution
    const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result: res });

    // Should transition to pickAbilityTarget with isPayingCost: true
    expect(G.stage).toBe('pickAbilityTarget');
    expect(G.activeResolution?.isPayingCost).toBe(true);

    // validTargets should only include the character card
    expect(G.activeResolution?.validTargets).toContain('hand-char');
    expect(G.activeResolution?.validTargets).not.toContain('hand-event');
  });

  it('should support targeting the entire front line for modifyBP', () => {
    const { G } = setupEffectTest();

    const opponentChar1 = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'opp-1',
      power: 3000,
    };
    const opponentChar2 = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'opp-2',
      power: 3000,
    };
    G.playerTwoField.frontLine = [opponentChar1, opponentChar2];

    const ability = {
      id: 'test-frontline-bp',
      timing: 'onAttack' as const,
      description: 'Reduce front line BP by 1000',
      actions: [{ type: 'modifyBP' as const, target: 'opponentFrontLine' as const, amount: -1000 }],
    };

    // Execute directly to test executeActions logic
    resolveEffect(G, ability, 'attacker', '0', true);

    // Now it should handle 'frontLine' correctly
    expect(resolvedBpDelta(G, opponentChar1)).toBe(-1000);
    expect(resolvedBpDelta(G, opponentChar2)).toBe(-1000);
  });
});
