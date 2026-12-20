import { describe, it, expect } from 'vitest';
import { moves } from './moves/main';
import {
  createTestGameState,
  createTestCard,
  createTestAbility,
  createTestField,
} from './test/factories';
import { EffectResolver } from './effectResolver';

describe('Validation: Once Per Turn enforcement', () => {
  const playerId = '0';

  const fixtureCWCard = createTestCard({
    gameCardId: 'fixtureCW-1',
    name: 'SampleDI SampleDJ (Geisha Form)',
    abilities: [
      createTestAbility({
        id: 'fixtureCW-activate',
        timing: 'activateMain',
        oncePerTurn: true,
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            count: 1,
            restrictions: { excludeSource: true },
          },
          {
            type: 'draw',
            count: 1,
          },
          {
            type: 'modifyBP',
            amount: 1000,
            target: 'self',
          },
        ],
      }),
    ],
  });

  const otherCard = createTestCard({
    gameCardId: 'other-1',
    name: 'Other Character',
  });

  it('should not allow activating SampleDI ability twice in the same turn', () => {
    const G = createTestGameState({
      playerId,
      playerField: createTestField({
        frontLine: [fixtureCWCard, otherCard],
        energyLine: [],
        hand: [],
        deck: [createTestCard({ gameCardId: 'deck-1' })],
        life: [],
        removal: [],
        sidelined: [],
        apLine: [],
        apAvailable: 1,
        energyAvailable: 3,
      }),
    });

    // 1. First activation
    const result1 = moves.activateMainAbility(G, playerId, 'fixtureCW-1');
    expect(result1).not.toBe('INVALID_MOVE');
    expect(G.pendingAbilities.length).toBe(1);

    // 2. Resolve the ability
    let res = EffectResolver.resolvePendingAbilityQueue(G, playerId);
    expect(res.status).toBe('WAITING_FOR_INPUT');
    expect(G.activeResolution?.phase).toBe('ITERATING_ACTIONS');

    // Select target for sideline
    EffectResolver.selectAbilityTarget(G, 'other-1');
    const confirmRes = EffectResolver.confirmAbilityTargets(G, playerId);
    expect(confirmRes.status).toBe('CONTINUE');

    // Phase 2: Continue resolution
    res = EffectResolver.resolvePendingAbilityQueue(
      G,
      playerId,
      confirmRes.status === 'CONTINUE' ? confirmRes.initialCount : 0,
    );
    expect(res.status).toBe('COMPLETE');
    expect(G.pendingAbilities.length).toBe(0);
    expect(G.activeResolution).toBeUndefined();

    // 3. Verify it was added to usedAbilities
    expect(G.turnHistory.usedAbilities).toContain('fixtureCW-activate');

    // 4. Second activation attempt
    const result2 = moves.activateMainAbility(G, playerId, 'fixtureCW-1');
    expect(result2).toBe('INVALID_MOVE');
  });
});
