import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { syncPassiveStatModifierFieldEffects } from './sync';
import { liveKeywordRemovalEffects } from './keywordRemoval';
import { projectLegacyResolvedEffects } from '../../attributes/projectLegacyResolvedAttributes';

describe('syncPassiveStatModifierFieldEffects', () => {
  it('leaves live stat modifiers and keyword removal out of authoritative storage', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source',
      abilities: [
        {
          id: 'aura',
          timing: 'continuous',
          actions: [
            { type: 'modifyBP', target: 'all', amount: 500 },
            { type: 'removeKeyword', target: 'battleOpponent', keyword: 'damage+' },
          ],
        },
      ],
    });
    G.playerField.frontLine = [source];

    syncPassiveStatModifierFieldEffects(G, source, '0');

    expect(G.fieldEffects).toEqual([]);
    expect(projectLegacyResolvedEffects(G).fieldEffects).toContainEqual(
      expect.objectContaining({ type: 'statModifier', sourceCardId: 'source' }),
    );
    expect(liveKeywordRemovalEffects(G)).toEqual([
      expect.objectContaining({ type: 'keywordRemoval', sourceCardId: 'source' }),
    ]);
  });
});
