import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { resolveDynamicCount } from './resolveDynamicCount';

describe('active AP dynamic count', () => {
  it('uses the evaluating player’s AP cards independently of the cached total', () => {
    const G = createTestGameState();
    G.playerField.apLine.forEach((card, index) => {
      card.isAvailable = index < 2;
      card.isUsed = index === 0;
    });
    G.playerTwoField.apLine.forEach((card) => {
      card.isAvailable = true;
      card.isUsed = false;
    });
    G.playerField.apAvailable = 0;
    G.playerTwoField.apAvailable = 0;

    const count = { source: 'apCount', state: 'active', baseValue: 0, perCount: 1 } as const;
    expect(resolveDynamicCount(G, '0', count)).toBe(1);
    expect(resolveDynamicCount(G, '1', count)).toBe(3);
  });
});
