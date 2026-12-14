import { describe, it, expect, vi } from 'vitest';
import { handleDamageResolution } from './handleDamageResolution';
import { createTestGameState } from '../../../../test/factories';

vi.mock('../resolveSkipBlock', () => ({
  resolveSkipBlock: vi.fn(),
}));

import { resolveSkipBlock } from '../resolveSkipBlock';

describe('handleDamageResolution', () => {
  it('calls resolveSkipBlock and advances to life triggers', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';

    handleDamageResolution(G, '0', undefined);

    expect(resolveSkipBlock).toHaveBeenCalledWith(G, '0', ['0', '1'], undefined);
    expect(G.combatState.phase).toBe('RESOLVING_LIFE_TRIGGERS');
  });
});
