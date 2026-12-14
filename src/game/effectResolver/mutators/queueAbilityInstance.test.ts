import { GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { queueAbilityInstance } from './queueAbilityInstance';
import { createTestTriggerBuffer, createTestGameState, createTestAbility } from '../../test/factories';

describe('queueAbilityInstance', () => {
  const createInitialState = (): GameState => createTestGameState();

  it('should push to end of queue when no active resolution', () => {
    const G = createInitialState();
    const inst1 = createTestTriggerBuffer({ sourceCardId: '1' });
    const inst2 = createTestTriggerBuffer({ sourceCardId: '2' });
    queueAbilityInstance(G, inst1);
    queueAbilityInstance(G, inst2);
    expect(G.pendingAbilities).toEqual([inst1, inst2]);
  });

  it('should insert after active resolution and increment nestedCount', () => {
    const G = createInitialState();
    const inst1 = createTestTriggerBuffer({ sourceCardId: '1' });
    const inst2 = createTestTriggerBuffer({ sourceCardId: '2' });
    const inst3 = createTestTriggerBuffer({ sourceCardId: '3' });

    G.pendingAbilities = [inst1, inst2];
    G.activeResolution = {
      ability: createTestAbility(),
      sourceCardId: '1',
      playerId: '0',
      nestedCount: 0,
    };

    queueAbilityInstance(G, inst3);
    expect(G.pendingAbilities[1]).toBe(inst3);
    expect(G.activeResolution.nestedCount).toBe(1);

    const inst4 = createTestTriggerBuffer({ sourceCardId: '4' });
    queueAbilityInstance(G, inst4);
    expect(G.pendingAbilities[2]).toBe(inst4);
    expect(G.activeResolution.nestedCount).toBe(2);
  });
});
