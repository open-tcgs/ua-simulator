import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import {
  getTargetGroupMaxSelectionCount,
  hasRangeTargetGroups,
  isRangeTargetGroupSelectionValid,
  matchesAnyRangeTargetGroupWithCapacity,
} from './targetGroups';
import { GroupedTargetAction } from './actionLike';

function zohakutenStyleAction(): GroupedTargetAction {
  return {
    type: 'sideline',
    target: 'choice',
    targetGroups: [
      { minCount: 0, maxCount: 1, restrictions: { name: 'SampleAA', zones: ['frontLine'] } },
      { minCount: 0, maxCount: 1, restrictions: { name: 'SampleEW', zones: ['frontLine'] } },
      { minCount: 0, maxCount: 1, restrictions: { name: 'SampleCD', zones: ['energyLine'] } },
    ],
  };
}

describe('target group range helpers', () => {
  it('detects range groups and computes their combined selection ceiling', () => {
    const action = zohakutenStyleAction();

    expect(hasRangeTargetGroups(action)).toBe(true);
    expect(getTargetGroupMaxSelectionCount(action)).toBe(3);
  });

  it('accepts unordered partial and complete selections within optional group capacity', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'fixtureAA', name: 'SampleAA', type: 'character' }),
          createTestCard({ gameCardId: 'fixtureEF', name: 'SampleEW', type: 'character' }),
        ],
        energyLine: [createTestCard({ gameCardId: 'fixtureBR', name: 'SampleCD', type: 'character' })],
      }),
    });
    const action = zohakutenStyleAction();

    expect(
      isRangeTargetGroupSelectionValid(
        G,
        action,
        'source',
        '0',
        ['fixtureEF', 'fixtureAA'],
        undefined,
        'partial',
      ),
    ).toBe(true);
    expect(
      isRangeTargetGroupSelectionValid(G, action, 'source', '0', ['fixtureBR', 'fixtureEF', 'fixtureAA']),
    ).toBe(true);
  });

  it('rejects duplicate selections and more cards than a group allows', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'fixtureAA-1', name: 'SampleAA', type: 'character' }),
          createTestCard({ gameCardId: 'fixtureAA-2', name: 'SampleAA', type: 'character' }),
        ],
      }),
    });
    const action = zohakutenStyleAction();

    expect(
      isRangeTargetGroupSelectionValid(G, action, 'source', '0', ['fixtureAA-1', 'fixtureAA-1']),
    ).toBe(false);
    expect(
      isRangeTargetGroupSelectionValid(G, action, 'source', '0', ['fixtureAA-1', 'fixtureAA-2']),
    ).toBe(false);
  });

  it('uses backtracking so overlapping groups do not fail greedily', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({
            gameCardId: 'flex',
            name: 'SampleAA',
            type: 'character',
            affinities: 'Demon',
          }),
          createTestCard({ gameCardId: 'strict', name: 'SampleAA', type: 'character' }),
        ],
      }),
    });
    const action: GroupedTargetAction = {
      type: 'sideline',
      target: 'choice',
      targetGroups: [
        { minCount: 1, maxCount: 1, restrictions: { name: 'SampleAA' } },
        { minCount: 1, maxCount: 1, restrictions: { affinity: 'Demon' } },
      ],
    };

    expect(isRangeTargetGroupSelectionValid(G, action, 'source', '0', ['flex', 'strict'])).toBe(
      true,
    );
  });

  it('checks capacity before offering a candidate as a valid next target', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'fixtureAA-1', name: 'SampleAA', type: 'character' }),
          createTestCard({ gameCardId: 'fixtureAA-2', name: 'SampleAA', type: 'character' }),
          createTestCard({ gameCardId: 'fixtureEF', name: 'SampleEW', type: 'character' }),
        ],
      }),
    });
    const action = zohakutenStyleAction();

    expect(
      matchesAnyRangeTargetGroupWithCapacity(G, action, 'source', '0', ['fixtureAA-1'], 'fixtureAA-2'),
    ).toBe(false);
    expect(
      matchesAnyRangeTargetGroupWithCapacity(G, action, 'source', '0', ['fixtureAA-1'], 'fixtureEF'),
    ).toBe(true);
  });
});
