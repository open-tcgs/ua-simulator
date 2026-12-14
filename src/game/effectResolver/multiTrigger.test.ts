import { createTestCard } from '../test/factories';
import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../test/factories';
import { triggerAbilities, commitTriggers } from '../effectResolver';
import { orchestration } from '../moves/triggerOrdering';
import { createOnTriggerDrawAbility, createOnTriggerSpecialAbility } from '../abilities';

function setupMultiTriggerTest() {
  const G = createTestGameState();
  return { G };
}

describe('Multi-Trigger Ordering', () => {
  it('should collect and order triggers correctly', () => {
    const { G } = setupMultiTriggerTest();

    // Create cards with known IDs
    const card1 = { ...createTestCard({ color: 'yellow' }), gameCardId: 'card-1' };
    const card2 = { ...createTestCard({ color: 'yellow' }), gameCardId: 'card-2' };

    // Explicitly set abilities with matching IDs
    card1.abilities = [createOnTriggerDrawAbility('card-1')];
    card2.abilities = [createOnTriggerSpecialAbility('card-2')];

    // 1. Collect them
    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'card-1' }, [card1], true);
    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'card-2' }, [card2], true);

    expect(G.triggerBuffer.length).toBe(2);
    expect(G.triggerBuffer[0].sourceCardId).toBe('card-1');
    expect(G.triggerBuffer[1].sourceCardId).toBe('card-2');

    // 2. Commit -> Stage transition
    const ctResult = commitTriggers(G, '0');
    if (ctResult.needsOrdering) G.stage = 'orderTriggers';
    expect(G.stage).toBe('orderTriggers');

    // 3. Order [1, 0] -> Special then Draw
    orchestration.chooseTriggerOrder(G, '0', { order: [1, 0] });

    expect(G.pendingAbilities.length).toBe(2);
    expect(G.pendingAbilities[0].ability.id).toContain('trigger-special');
    expect(G.pendingAbilities[1].ability.id).toContain('trigger-draw');
  });

  it('should handle simultaneous triggers for BOTH players (AP then NAP)', () => {
    const { G } = setupMultiTriggerTest();

    const p1Card = { ...createTestCard({ color: 'yellow' }), gameCardId: 'p1-card' };
    p1Card.abilities = [createOnTriggerDrawAbility('p1-card')];

    const p2Card1 = { ...createTestCard({ color: 'blue' }), gameCardId: 'p2-card-1' };
    p2Card1.abilities = [createOnTriggerSpecialAbility('p2-card-1')];

    const p2Card2 = { ...createTestCard({ color: 'blue' }), gameCardId: 'p2-card-2' };
    p2Card2.abilities = [createOnTriggerSpecialAbility('p2-card-2')];

    // Trigger P1
    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'p1-card' }, [p1Card], true);
    // Trigger P2
    triggerAbilities(G, 'onTrigger', { playerId: '1', sourceCardId: 'p2-card-1' }, [p2Card1], true);
    triggerAbilities(G, 'onTrigger', { playerId: '1', sourceCardId: 'p2-card-2' }, [p2Card2], true);

    expect(G.triggerBuffer.length).toBe(3);

    // Commit as P1 (AP)
    const ctResult = commitTriggers(G, '0');
    if (ctResult.needsOrdering) G.stage = 'orderTriggers';

    // AP (P1) trigger should be committed immediately
    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].sourceCardId).toBe('p1-card');

    // Buffer should still have NAP triggers
    expect(G.triggerBuffer.length).toBe(2);
    expect(G.stage).toBe('orderTriggers');
    expect(G.triggerBufferPlayerId).toBe('1');
  });
});
