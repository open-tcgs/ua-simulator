import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../test/factories';
import { getFrontLineLimit, getFrontLineLimitAfterPlacement } from './getFrontLineLimit';

describe('getFrontLineLimit', () => {
  it('defaults to four without modifiers', () => {
    const G = createTestGameState();

    expect(getFrontLineLimit(G, '0')).toBe(4);
  });

  it('applies front-line continuous limit reductions', () => {
    const colossal = createTestCard({
      gameCardId: 'colossal',
      abilities: [
        createTestAbility({
          id: 'front-line-limit',
          timing: 'continuous',
          actions: [
            {
              type: 'modifyFrontLineLimit',
              amount: -1,
              conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
            },
          ],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [colossal],
      }),
    });

    expect(getFrontLineLimit(G, '0')).toBe(3);
  });

  it('does not apply energy-line reductions gated to front line', () => {
    const colossal = createTestCard({
      gameCardId: 'colossal',
      abilities: [
        createTestAbility({
          id: 'front-line-limit',
          timing: 'continuous',
          actions: [
            {
              type: 'modifyFrontLineLimit',
              amount: -1,
              conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
            },
          ],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        energyLine: [colossal],
      }),
    });

    expect(getFrontLineLimit(G, '0')).toBe(4);
  });

  it('applies a pending front-line reduction as if the card were already placed', () => {
    const colossal = createTestCard({
      gameCardId: 'colossal',
      abilities: [
        createTestAbility({
          id: 'front-line-limit',
          timing: 'continuous',
          actions: [
            {
              type: 'modifyFrontLineLimit',
              amount: -1,
              conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
            },
          ],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        hand: [colossal],
        frontLine: [
          createTestCard({ gameCardId: 'front-1' }),
          createTestCard({ gameCardId: 'front-2' }),
          createTestCard({ gameCardId: 'front-3' }),
        ],
      }),
    });

    expect(getFrontLineLimit(G, '0')).toBe(4);
    Object.freeze(G.playerField.hand);
    Object.freeze(G.playerField.frontLine);
    const rejectDescriptors = {
      getOwnPropertyDescriptor() {
        throw new Error('An observed state only supports getter reads');
      },
    };
    G.playerField = new Proxy(G.playerField, rejectDescriptors);
    expect(getFrontLineLimitAfterPlacement(new Proxy(G, rejectDescriptors), '0', 'colossal')).toBe(
      3,
    );
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['colossal']);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual([
      'front-1',
      'front-2',
      'front-3',
    ]);
  });
});
