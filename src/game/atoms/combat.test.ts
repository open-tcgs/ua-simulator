import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { applyDoubleBlock } from './combat';

describe('applyDoubleBlock', () => {
  it.each([1, 2, 3])('uses one ready attempt on the first block at rest %i', (duration) => {
    const G = createTestGameState();
    const blocker = createTestCard({
      restForDuration: duration,
      keywords: { doubleBlock: { name: 'doubleBlock', value: 1 } },
    });
    G.turnHistory.blockCount[blocker.gameCardId] = 1;

    applyDoubleBlock(G, blocker);

    expect(blocker.restForDuration).toBe(duration - 1);
  });
});
