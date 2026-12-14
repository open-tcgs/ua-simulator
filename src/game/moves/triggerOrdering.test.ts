import { describe, it, expect } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
  createTestTriggerBuffer,
} from '../test/factories';
import { orchestration } from './triggerOrdering';
import {
  markCompletionTriggerGroups,
  openQueuedPlayTriggerOrder,
  queuePlayedTriggerGroups,
} from '../effectResolver/logic/playTriggerOrdering';

describe('chooseTriggerOrder', () => {
  it('offers a produced On Play with its remaining sibling and leaves other groups queued', () => {
    const trigger = (sourceCardId: string, playerId: string, movementBatchId?: string) =>
      createTestTriggerBuffer({
        sourceCardId,
        playerId,
        ability: createTestAbility({ timing: movementBatchId ? 'onSidelined' : 'onPlayed' }),
        context: { playerId, movementBatchId },
      });
    const completed = trigger('completed', '0', 'original-mill');
    const child = trigger('child', '0');
    const sibling = trigger('sibling', '0', 'original-mill');
    const otherPlayer = trigger('other-player', '1', 'original-mill');
    const later = trigger('later', '0', 'another-mill');
    const G = createTestGameState({ pendingAbilities: [child, sibling, otherPlayer, later] });

    markCompletionTriggerGroups(G.pendingAbilities, completed, 1);
    expect(openQueuedPlayTriggerOrder(G)).toMatchObject({ stage: 'orderTriggers', playerId: '0' });
    expect(G.triggerBuffer).toEqual([child, sibling]);
    expect(G.pendingAbilities).toEqual([otherPlayer, later]);
    expect(orchestration.chooseTriggerOrder(G, '1', { order: [1, 0] })).toBe(INVALID_MOVE);
    expect(orchestration.chooseTriggerOrder(G, '0', { order: [1, 0] })).not.toBe(INVALID_MOVE);
    expect(G.pendingAbilities).toEqual([sibling, child, otherPlayer, later]);
  });

  it('queues triggers in specified order and cleans up buffer', () => {
    const G = createTestGameState();
    const t1 = createTestTriggerBuffer({ sourceCardId: 'c1', playerId: '0' });
    const t2 = createTestTriggerBuffer({ sourceCardId: 'c2', playerId: '0' });

    G.triggerBuffer = [t1, t2];
    G.triggerBufferPlayerId = '0';

    // Order: second trigger then first trigger
    const result = orchestration.chooseTriggerOrder(G, '0', { order: [1, 0] });

    expect(result).not.toBe(INVALID_MOVE);
    expect(G.pendingAbilities).toHaveLength(2);
    expect(G.pendingAbilities[0].sourceCardId).toBe('c2');
    expect(G.pendingAbilities[1].sourceCardId).toBe('c1');
    expect(G.triggerBuffer).toHaveLength(0);
    expect(G.triggerBufferPlayerId).toBeNull();
  });

  it('orders a nested play group ahead of older work and preserves the separate buffer', () => {
    const trigger = (sourceCardId: string) =>
      createTestTriggerBuffer({
        sourceCardId,
        playerId: '0',
        ability: createTestAbility({ timing: 'onPlayed' }),
      });
    const unrelated = trigger('unrelated');
    const G = createTestGameState({
      activeResolution: { playerId: '0', sourceCardId: 'parent' },
      pendingAbilities: [trigger('parent'), trigger('older')],
      triggerBuffer: [unrelated],
      triggerBufferPlayerId: '1',
    });
    queuePlayedTriggerGroups(G, [trigger('first'), trigger('second')], '0');
    expect(openQueuedPlayTriggerOrder(G)).toBeUndefined();
    G.pendingAbilities.shift();
    G.activeResolution = undefined;

    expect(openQueuedPlayTriggerOrder(G)).toMatchObject({ stage: 'orderTriggers', playerId: '0' });
    expect(G.triggerBuffer.map(({ sourceCardId }) => sourceCardId)).toEqual(['first', 'second']);
    expect(orchestration.chooseTriggerOrder(G, '0', { order: [1, 1] })).toBe(INVALID_MOVE);
    expect(orchestration.chooseTriggerOrder(G, '0', { order: [1, 0] })).not.toBe(INVALID_MOVE);
    expect(G.pendingAbilities.map(({ sourceCardId }) => sourceCardId)).toEqual([
      'second',
      'first',
      'older',
    ]);
    expect(G.triggerBuffer).toEqual([unrelated]);
    expect(G.triggerBufferPlayerId).toBe('1');
    expect(G.suspendedTriggerBuffer).toBeUndefined();
  });

  it.each(['mixed', 'separate occurrence', 'unknown index', 'other controller'] as const)(
    'rejects a short optional order for %s',
    (scenario) => {
      const first = createTestCard({ gameCardId: 'copy-1' });
      const second = createTestCard({ ...first, gameCardId: 'copy-2' });
      const ability = createTestAbility({
        timing: 'onAttackEnd',
        triggerZones: ['sidelined'],
        optional: true,
        namedOPT: 'one-use',
      });
      const G = createTestGameState({
        playerField: createTestField({ sidelined: [first, second] }),
        triggerBufferPlayerId: '0',
        triggerBuffer: [first, second].map((card, index) =>
          createTestTriggerBuffer({
            sourceCardId: card.gameCardId,
            playerId: scenario === 'other controller' && index === 1 ? '1' : '0',
            ability:
              scenario === 'mixed' && index === 1 ? { ...ability, optional: false } : ability,
            context: {
              playerId: '0',
              correlationId: scenario === 'separate occurrence' && index === 1 ? 'later' : 'attack',
            },
          }),
        ),
      });

      // The other controller's separate one-trigger batch expects a full order, not a decline.
      const order = scenario === 'unknown index' ? [3] : [];
      expect(orchestration.chooseTriggerOrder(G, '0', { order })).toBe(INVALID_MOVE);
      expect(G.triggerBuffer).toHaveLength(2);
      expect(G.pendingAbilities).toEqual([]);
    },
  );

  it('returns INVALID_MOVE when called by the wrong player', () => {
    const G = createTestGameState();
    G.triggerBufferPlayerId = '0';

    const result = orchestration.chooseTriggerOrder(G, '1', { order: [] });
    expect(result).toBe(INVALID_MOVE);
  });

  it('returns INVALID_MOVE when order length mismatches trigger count', () => {
    const G = createTestGameState();
    const t1 = createTestTriggerBuffer({ playerId: '0' });
    G.triggerBuffer = [t1];
    G.triggerBufferPlayerId = '0';

    const result = orchestration.chooseTriggerOrder(G, '0', { order: [0, 1] });
    expect(result).toBe(INVALID_MOVE);
  });

  it('only removes the current player’s triggers from buffer (other player triggers remain)', () => {
    const G = createTestGameState();
    const t0 = createTestTriggerBuffer({ sourceCardId: 'p0', playerId: '0' });
    const t1 = createTestTriggerBuffer({ sourceCardId: 'p1', playerId: '1' });

    G.triggerBuffer = [t0, t1];
    G.triggerBufferPlayerId = '0';

    orchestration.chooseTriggerOrder(G, '0', { order: [0] });

    expect(G.triggerBuffer).toHaveLength(1);
    expect(G.triggerBuffer[0].sourceCardId).toBe('p1');
    expect(G.triggerBufferPlayerId).toBeNull();
  });

  it('Player 2 can order triggers (Symmetry)', () => {
    const G = createTestGameState();
    const t1 = createTestTriggerBuffer({ sourceCardId: 'c1', playerId: '1' });
    G.triggerBuffer = [t1];
    G.triggerBufferPlayerId = '1';

    const result = orchestration.chooseTriggerOrder(G, '1', { order: [0] });

    expect(result).not.toBe(INVALID_MOVE);
    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.pendingAbilities[0].playerId).toBe('1');
    expect(G.triggerBuffer).toHaveLength(0);
  });

  it('commits only the stable life-trigger group selected by the damaged player', () => {
    const G = createTestGameState();
    const first = createTestTriggerBuffer({ sourceCardId: 'life-1', playerId: '0' });
    const second = createTestTriggerBuffer({ sourceCardId: 'life-2', playerId: '0' });
    G.lifeTriggerWindows = [
      {
        id: 'life-trigger-1',
        damagedPlayerId: '0',
        unresolvedGroups: [
          {
            id: 'life-trigger-1:life-1',
            sourceCardId: 'life-1',
            playerId: '0',
            abilities: [first],
          },
          {
            id: 'life-trigger-1:life-2',
            sourceCardId: 'life-2',
            playerId: '0',
            abilities: [second],
          },
        ],
      },
    ];
    G.triggerBufferPlayerId = '0';

    const result = orchestration.chooseTriggerOrder(G, '0', {
      batchId: 'life-trigger-1',
      groupId: 'life-trigger-1:life-2',
    });

    expect(result).not.toBe(INVALID_MOVE);
    expect(G.pendingAbilities.map((pending) => pending.sourceCardId)).toEqual(['life-2']);
    expect(G.lifeTriggerWindows[0].currentGroupId).toBe('life-trigger-1:life-2');
    expect(G.lifeTriggerWindows[0].unresolvedGroups.map((group) => group.id)).toEqual([
      'life-trigger-1:life-1',
    ]);
  });

  it('rejects a crafted life-window selection while generic triggers are still buffered', () => {
    const G = createTestGameState();
    const observer = createTestTriggerBuffer({
      sourceCardId: 'same-owner-observer',
      playerId: '0',
      ability: { id: 'observer', timing: 'onSidelined', actions: [] },
    });
    const first = createTestTriggerBuffer({ sourceCardId: 'life-1', playerId: '0' });
    const second = createTestTriggerBuffer({ sourceCardId: 'life-2', playerId: '0' });
    G.triggerBuffer = [observer];
    G.triggerBufferPlayerId = '0';
    G.lifeTriggerWindows = [
      {
        id: 'life-trigger-1',
        damagedPlayerId: '0',
        unresolvedGroups: [
          {
            id: 'life-trigger-1:life-1',
            sourceCardId: 'life-1',
            playerId: '0',
            abilities: [first],
          },
          {
            id: 'life-trigger-1:life-2',
            sourceCardId: 'life-2',
            playerId: '0',
            abilities: [second],
          },
        ],
      },
    ];

    expect(
      orchestration.chooseTriggerOrder(G, '0', {
        batchId: 'life-trigger-1',
        groupId: 'life-trigger-1:life-2',
      }),
    ).toBe(INVALID_MOVE);
    expect(G.pendingAbilities).toEqual([]);
    expect(G.lifeTriggerWindows[0].unresolvedGroups.map((group) => group.id)).toEqual([
      'life-trigger-1:life-1',
      'life-trigger-1:life-2',
    ]);
  });
});
