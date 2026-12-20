import { describe, it, expect } from 'vitest';
import { getEffectiveCount } from './getEffectiveCount';
import { createTestGameState, createTestCard, createTestField } from '../../test/factories';

describe('getEffectiveCount', () => {
  type TestAction = Parameters<typeof getEffectiveCount>[1];
  const fixtureFW = createTestCard({ name: 'FixtureFW', gameCardId: 'fixtureFW' });
  const G = createTestGameState({
    playerField: createTestField({
      frontLine: [fixtureFW],
    }),
  });

  const sourceCardId = 'source';
  const playerId = '0';

  it('should return base count if no conditionalCount is present', () => {
    const action: TestAction = { type: 'draw', count: 2 };
    expect(getEffectiveCount(G, action, sourceCardId, playerId)).toBe(2);
  });

  it('should return undefined if count is missing', () => {
    const action: TestAction = { type: 'draw' };
    expect(getEffectiveCount(G, action, sourceCardId, playerId)).toBeUndefined();
  });

  it('should override count if condition matches', () => {
    const action: TestAction = {
      type: 'draw',
      count: 1,
      conditionalCount: [
        {
          conditions: [{ type: 'cardExists', targetCardName: 'FixtureFW' }],
          count: 3,
        },
      ],
    };
    expect(getEffectiveCount(G, action, sourceCardId, playerId)).toBe(3);
  });

  it('should override count to "all" if condition matches', () => {
    const action: TestAction = {
      type: 'draw',
      count: 1,
      conditionalCount: [
        {
          conditions: [{ type: 'cardExists', targetCardName: 'FixtureFW' }],
          count: 'all',
        },
      ],
    };
    expect(getEffectiveCount(G, action, sourceCardId, playerId)).toBe('all');
  });

  it('should respect the last matching condition', () => {
    const action: TestAction = {
      type: 'draw',
      count: 1,
      conditionalCount: [
        {
          conditions: [{ type: 'cardExists', targetCardName: 'FixtureFW' }],
          count: 2,
        },
        {
          conditions: [{ type: 'cardExists', targetCardName: 'FixtureFW' }],
          count: 3,
        },
      ],
    };
    expect(getEffectiveCount(G, action, sourceCardId, playerId)).toBe(3);
  });

  it('should not override if condition does not match', () => {
    const action: TestAction = {
      type: 'draw',
      count: 1,
      conditionalCount: [
        {
          conditions: [{ type: 'cardExists', targetCardName: 'Bob' }],
          count: 3,
        },
      ],
    };
    expect(getEffectiveCount(G, action, sourceCardId, playerId)).toBe(1);
  });

  it('should support dynamicCount', () => {
    const action: TestAction = {
      type: 'draw',
      dynamicCount: {
        baseValue: 1,
        perCount: 1,
        source: 'fieldCount',
        restrictions: { name: 'FixtureFW' },
      },
    };
    // G has 1 FixtureFW
    expect(getEffectiveCount(G, action, sourceCardId, playerId)).toBe(2);
  });

  it('should resolve object count against the explicit source card id', () => {
    const sourceCard = createTestCard({
      gameCardId: 'count-source',
      cardsUnder: [
        createTestCard({ gameCardId: 'private-under', visibility: 'private' }),
        createTestCard({ gameCardId: 'public-under', visibility: 'public' }),
      ],
    });
    const state = createTestGameState({
      playerField: createTestField({
        frontLine: [sourceCard],
      }),
    });
    const action: TestAction = {
      type: 'draw',
      dynamicCount: {
        baseValue: 1,
        perCount: 2,
        source: 'cardsUnderCount',
        restrictions: { visibility: 'hidden' },
      },
    };

    expect(getEffectiveCount(state, action, 'count-source', playerId)).toBe(3);
  });

  it('should support dynamicCount in conditionalCount', () => {
    const action: TestAction = {
      type: 'draw',
      count: 1,
      conditionalCount: [
        {
          conditions: [{ type: 'cardExists', targetCardName: 'FixtureFW' }],
          count: {
            baseValue: 1,
            perCount: 2,
            source: 'fieldCount',
            restrictions: { name: 'FixtureFW' },
          },
        },
      ],
    };
    // G has 1 FixtureFW -> 1 + 1*2 = 3
    expect(getEffectiveCount(G, action, sourceCardId, playerId)).toBe(3);
  });

  it('should resolve conditional dynamic count against the explicit source card id', () => {
    const sourceCard = createTestCard({
      gameCardId: 'conditional-count-source',
      cardsUnder: [
        createTestCard({ gameCardId: 'private-one', visibility: 'private' }),
        createTestCard({ gameCardId: 'private-two', visibility: 'private' }),
        createTestCard({ gameCardId: 'public-one', visibility: 'public' }),
      ],
    });
    const state = createTestGameState({
      playerField: createTestField({
        frontLine: [fixtureFW, sourceCard],
      }),
    });
    const action: TestAction = {
      type: 'draw',
      count: 1,
      conditionalCount: [
        {
          conditions: [{ type: 'cardExists', targetCardName: 'FixtureFW' }],
          count: {
            baseValue: 0,
            perCount: 1,
            source: 'cardsUnderCount',
            restrictions: { visibility: 'hidden' },
          },
        },
      ],
    };

    expect(getEffectiveCount(state, action, 'conditional-count-source', playerId)).toBe(2);
  });
});
