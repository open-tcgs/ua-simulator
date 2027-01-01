import type { Card } from '../../../types/card/publicTypes';
import type { CardCondition } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import { describe, expect, it } from 'vitest';
import { cardsUnderCountHandler } from './cardsUnderCount';

function createUnderCard(
  gameCardId: string,
  visibility: Card['visibility'],
  overrides: Partial<Card> = {},
): Card {
  return {
    ...createTestCard({ gameCardId, visibility }),
    ...overrides,
    visibility,
  };
}

describe('Condition: cardsUnderCount', () => {
  it('counts every card under the source when no restrictions are present', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source',
      cardsUnder: [
        createUnderCard('private-under', 'private'),
        createUnderCard('public-under', 'public'),
      ],
    });
    G.playerField.frontLine = [source];

    const condition: CardCondition = {
      type: 'cardsUnderCount',
      operator: '>=',
      value: 2,
    };

    expect(cardsUnderCountHandler(G, condition, 'source', '0')).toBe(true);
  });

  it('counts only cards matching the visibility restriction', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source',
      cardsUnder: [
        createUnderCard('raid-base', 'public'),
        createUnderCard('face-down-card', 'private'),
      ],
    });
    G.playerField.frontLine = [source];

    const condition: CardCondition = {
      type: 'cardsUnderCount',
      operator: '>=',
      value: 1,
      restrictions: { visibility: 'hidden' },
    };

    expect(cardsUnderCountHandler(G, condition, 'source', '0')).toBe(true);

    source.cardsUnder = [createUnderCard('raid-base', 'public')];
    expect(cardsUnderCountHandler(G, condition, 'source', '0')).toBe(false);
  });


  it.each(['private', 'hidden'] as const)(
    'counts %s face-down attachments without counting the public Raid base',
    (visibility) => {
      const G = createTestGameState();
      const base = createUnderCard('raid-base', 'public');
      const faceDown = Array.from({ length: 4 }, (_, index) =>
        createUnderCard('attachment-' + index, visibility),
      );
      const source = createTestCard({ gameCardId: 'source', cardsUnder: [base, ...faceDown] });
      G.playerField.frontLine = [source];
      const matches = (operator: '==' | '>=', value: number) =>
        cardsUnderCountHandler(
          G,
          { type: 'cardsUnderCount', operator, value, restrictions: { visibility: 'private' } },
          'source',
          '0',
        );

      expect(matches('>=', 4)).toBe(true);
      expect(matches('==', 0)).toBe(false);
      source.cardsUnder = [base, ...faceDown.slice(0, 2)];
      expect(matches('>=', 4)).toBe(false);
      expect(matches('==', 2)).toBe(true);
      expect(matches('==', 0)).toBe(false);
      source.cardsUnder = [base];
      expect(matches('==', 0)).toBe(true);
    },
  );

  it('applies visibility together with other card restrictions', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source',
      cardsUnder: [
        createUnderCard('private-character', 'private', { type: 'character' }),
        createUnderCard('public-event', 'public', { type: 'event' }),
        createUnderCard('private-event', 'private', { type: 'event' }),
      ],
    });
    G.playerField.frontLine = [source];

    const condition: CardCondition = {
      type: 'cardsUnderCount',
      operator: '==',
      value: 1,
      restrictions: {
        type: 'event',
        visibility: 'hidden',
      },
    };

    expect(cardsUnderCountHandler(G, condition, 'source', '0')).toBe(true);
  });
});

it('counts matching cards from the triggering card previous state when requested', () => {
  const G = createTestGameState();
  G.playerField.sidelined = [createTestCard({ gameCardId: 'source', cardsUnder: [] })];
  const condition: CardCondition = {
    type: 'cardsUnderCount',
    checkProperty: 'triggeringCardPreviousState',
    operator: '>=',
    value: 1,
    restrictions: { visibility: 'hidden' },
  };

  expect(
    cardsUnderCountHandler(G, condition, 'source', '0', {
      playerId: '0',
      triggeringCardId: 'source',
      triggeringCardPreviousState: {
        cardsUnder: [createUnderCard('private-under', 'private')],
      },
    }),
  ).toBe(true);
  expect(cardsUnderCountHandler(G, condition, 'source', '0', { playerId: '0' })).toBe(false);
});
