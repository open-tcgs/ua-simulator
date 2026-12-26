import { describe, expect, it } from 'vitest';
import type { EffectAction, PendingAbility } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import { prepareTargetEffect } from './conditionalTargetEffect';

describe('departure hand discard', () => {
  const action: Extract<EffectAction, { type: 'sideline' }> = {
    type: 'sideline',
    target: 'choice',
    dynamicCount: {
      source: 'cardsUnderCount',
      checkProperty: 'triggeringCardPreviousState',
      restrictions: { visibility: 'private' },
      baseValue: 0,
      perCount: 1,
    },
    restrictions: { zones: ['hand'] },
  };

  function setup(handSize: number, step: EffectAction = action) {
    const G = createTestGameState();
    G.playerField.hand = Array.from({ length: handSize }, (_, i) =>
      createTestCard({ gameCardId: 'hand-' + i }),
    );
    G.activeResolution = {
      context: {
        playerId: '0',
        triggeringCardId: 'top',
        triggeringCardPreviousState: {
          cardsUnder: [
            createTestCard({ gameCardId: 'base', visibility: 'public' }),
            createTestCard({ gameCardId: 'first', visibility: 'private' }),
            createTestCard({ gameCardId: 'second', visibility: 'private' }),
          ],
        },
      },
    };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'top',
      ability: { id: 'discard', timing: 'onSidelined', actions: [step] },
    };
    return { G, pending };
  }

  it.each([
    [3, 2],
    [1, 1],
    [0, 0],
  ])('quotes an exact count for a hand of %i', (size, count) => {
    const { G, pending } = setup(size);
    const prepared = prepareTargetEffect(G, pending, 0, '0');
    expect(prepared).toMatchObject({
      count,
      restrictions: { minSelection: count, maxSelection: count },
      isInteractive: count > 0,
    });
    expect(G.activeResolution?.ability?.actions[0]).toBe(prepared);
    expect(pending.ability.actions[0]).toBe(prepared);
    expect(action.restrictions).toEqual({ zones: ['hand'] });
  });

  it('preserves explicit optional selection bounds', () => {
    const optional = { ...action, restrictions: { ...action.restrictions, minSelection: 0 } };
    const { G, pending } = setup(3, optional);
    expect(prepareTargetEffect(G, pending, 0, '0')).toBe(optional);
  });
});
