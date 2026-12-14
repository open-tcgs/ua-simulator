import { describe, expect, it } from 'vitest';
import type { PreventBlockingAction } from '../../types/actions/preventBlocking';
import { createTestGameState } from '../test/factories';
import { preventBlockingHandler } from './preventBlocking';

describe('preventBlocking target resolution', () => {
  it.each([undefined, { type: 'firstAttackByRestrictedCardOpponent' } as const])(
    'restricts only the last chosen character with scope %j',
    (blockingScope) => {
      const G = createTestGameState();
      G.activeResolution = {
        sourceCardId: 'source',
        ability: { id: 'ability', timing: 'activateMain', actions: [] },
        targets: ['chosen'],
        targetHistory: [['chosen']],
      };
      const action: PreventBlockingAction = {
        type: 'preventBlocking',
        target: 'lastChosen',
        blockingScope,
      };
      expect(preventBlockingHandler(G, action, 'source', '0')).toBe(1);
      expect(G.fieldEffects).toHaveLength(1);
      expect(G.fieldEffects[0]).toMatchObject({
        type: 'blockingRestriction',
        targetCardIds: ['chosen'],
      });
    },
  );

  it('does not turn an empty explicit selection into a global restriction', () => {
    const G = createTestGameState();
    expect(
      preventBlockingHandler(
        G,
        {
          type: 'preventBlocking',
          target: 'self',
          targetCardIds: [],
        },
        'source',
        '0',
      ),
    ).toBe(0);
    expect(G.fieldEffects).toEqual([]);
  });

  it('preserves intentionally untargeted restrictions', () => {
    const G = createTestGameState();
    expect(preventBlockingHandler(G, { type: 'preventBlocking' }, 'source', '0')).toBe(1);
    expect(G.fieldEffects[0]).toMatchObject({
      type: 'blockingRestriction',
      targetCardIds: undefined,
    });
  });

  it('does not broaden an unresolved lastChosen target into a global restriction', () => {
    const G = createTestGameState();
    expect(
      preventBlockingHandler(G, { type: 'preventBlocking', target: 'lastChosen' }, 'source', '0'),
    ).toBe(0);
    expect(G.fieldEffects).toEqual([]);
  });
});
