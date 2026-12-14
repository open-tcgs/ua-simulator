import { describe, expect, it } from 'vitest';
import { buildAbilityMoveCause } from './zoneChangeCause';

describe('buildAbilityMoveCause', () => {
  it('records the authoritative resolving controller with ability movement provenance', () => {
    expect(
      buildAbilityMoveCause('sidelined', 'ability-source', 'batch', {
        executeActions: () => 0,
        resolvingPlayerId: '1',
      }),
    ).toEqual({
      category: 'ability',
      kind: 'directSideline',
      sourceCardId: 'ability-source',
      sourcePlayerId: '1',
      movementBatchId: 'batch',
    });
  });
});
