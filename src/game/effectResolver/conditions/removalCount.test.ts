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
        gameCardId: 'zero-ichibe-a',
        name: 'SampleBP SampleBQ',
        affinities: 'Squad Zero',
      }),
      createTestCard({
        gameCardId: 'zero-ichibe-b',
        name: 'SampleBP SampleBQ',
        affinities: 'Squad Zero',
      }),
      createTestCard({
        gameCardId: 'zero-ouetsu',
        name: 'SampleDP SampleDQ',
        affinities: 'Squad Zero',
      }),
      createTestCard({
        gameCardId: 'other',
        name: 'Other',
        affinities: 'Thirteen Court Guard Squads',
      }),
    ];
    const condition: CardCondition = {
      type: 'removalCount',
      operator: '>=',
      value: 2,
      restrictions: { affinity: 'Squad Zero' },
      distinctBy: 'name',
    };

    expect(removalCountHandler(G, condition, sourceCardId, '0')).toBe(true);
  });

  it('does not count duplicate matching names toward a distinct threshold', () => {
    const G = createTestGameState();
    G.playerField.removal = [
      createTestCard({
        gameCardId: 'zero-ichibe-a',
        name: 'SampleBP SampleBQ',
        affinities: 'Squad Zero',
      }),
      createTestCard({
        gameCardId: 'zero-ichibe-b',
        name: 'SampleBP SampleBQ',
        affinities: 'Squad Zero',
      }),
    ];
    const condition: CardCondition = {
      type: 'removalCount',
      operator: '>=',
      value: 2,
      restrictions: { affinity: 'Squad Zero' },
      distinctBy: 'name',
    };

    expect(removalCountHandler(G, condition, sourceCardId, '0')).toBe(false);
  });
});
