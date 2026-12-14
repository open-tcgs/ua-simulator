import { describe, it, expect } from 'vitest';
import { handleResolvingLifeTriggers } from './handleResolvingLifeTriggers';
import { createTestGameState } from '../../../../test/factories';

describe('handleResolvingLifeTriggers', () => {
  it('advances to RESOLVING_END_TRIGGERS', () => {
    const G = createTestGameState();
    G.combatState.phase = 'RESOLVING_LIFE_TRIGGERS';

    handleResolvingLifeTriggers(G, '0');

    expect(G.combatState.phase).toBe('RESOLVING_END_TRIGGERS');
  });
});
