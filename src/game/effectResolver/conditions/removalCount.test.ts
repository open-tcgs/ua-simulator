import { CardCondition } from '@core-types';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { removalCountHandler } from './removalCount';

describe('removalCountHandler', () => {
  const sourceCardId = 'removal-source';

  it('counts only matching cards with distinct printed names when requested', () => {
    const G = createTestGameState();
    G.playerField.removal = [
      createTestCard({
        gameCardId: 'zero-fixtureBI-a',
        name: 'SampleBP SampleBQ',
        affinities: 'Squad Alpha',
      }),
      createTestCard({
        gameCardId: 'zero-fixtureBI-b',
        name: 'SampleBP SampleBQ',
        affinities: 'Squad Alpha',
      }),
      createTestCard({
        gameCardId: 'zero-sampleProvider',
        name: 'SampleDP SampleDQ',
        affinities: 'Squad Alpha',
      }),
      createTestCard({
        gameCardId: 'other',
        name: 'Other',
        affinities: 'Thirteen Guard Teams',
      }),
    ];
    const condition: CardCondition = {
      type: 'removalCount',
      operator: '>=',
      value: 2,
      restrictions: { affinity: 'Squad Alpha' },
      distinctBy: 'name',
    };

    expect(removalCountHandler(G, condition, sourceCardId, '0')).toBe(true);
  });

  it('does not count duplicate matching names toward a distinct threshold', () => {
    const G = createTestGameState();
    G.playerField.removal = [
      createTestCard({
        gameCardId: 'zero-fixtureBI-a',
        name: 'SampleBP SampleBQ',
        affinities: 'Squad Alpha',
      }),
      createTestCard({
        gameCardId: 'zero-fixtureBI-b',
        name: 'SampleBP SampleBQ',
        affinities: 'Squad Alpha',
      }),
    ];
    const condition: CardCondition = {
      type: 'removalCount',
      operator: '>=',
      value: 2,
      restrictions: { affinity: 'Squad Alpha' },
      distinctBy: 'name',
    };

    expect(removalCountHandler(G, condition, sourceCardId, '0')).toBe(false);
  });
});
