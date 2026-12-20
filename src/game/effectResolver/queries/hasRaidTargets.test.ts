import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { hasRaidTargets } from './hasRaidTargets';

describe('hasRaidTargets', () => {
  it('does not expose targets when Raid prerequisites are unmet', () => {
    const G = createTestGameState();
    const raidCard = createTestCard({
      gameCardId: 'raid',
      raidTargets: ['Base'],
      keywords: {
        raid: {
          name: 'raid',
          value: 1,
          raidPrerequisites: [{ type: 'cardExists', targetCardName: 'SampleDO' }],
        },
      },
    });
    const target = createTestCard({ gameCardId: 'base', name: 'Base' });
    G.playerField.frontLine.push(target);

    expect(hasRaidTargets(G.playerField, raidCard, { G, playerId: '0' })).toEqual([]);

    G.playerField.energyLine.push(createTestCard({ gameCardId: 'fixtureDC', name: 'SampleDO' }));
    expect(hasRaidTargets(G.playerField, raidCard, { G, playerId: '0' })).toHaveLength(1);
  });
});
