import { describe, expect, it } from 'vitest';
import { CardCondition } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { zoneCountHandler } from './zoneCount';

function cards(count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) =>
    createTestCard({ gameCardId: `${prefix}-${index}` }),
  );
}

function createState() {
  return createTestGameState({
    playerId: '0',
    playerField: createTestField({
      life: cards(2, 'p0-life'),
      hand: cards(3, 'p0-hand'),
      sidelined: [
        createTestCard({ gameCardId: 'p0-red-character', color: 'red', type: 'character' }),
        createTestCard({ gameCardId: 'p0-blue-character', color: 'blue', type: 'character' }),
      ],
      frontLine: [
        createTestCard({
          gameCardId: 'p0-front-with-under',
          cardsUnder: cards(2, 'p0-under'),
        }),
      ],
    }),
    playerTwoField: createTestField({
      life: cards(3, 'p1-life'),
      hand: cards(1, 'p1-hand'),
      sidelined: [
        createTestCard({ gameCardId: 'p1-red-character', color: 'red', type: 'character' }),
      ],
    }),
  });
}

describe('Condition: zoneCount', () => {
  it('sums one zone across self and opponent fields', () => {
    const condition: CardCondition = {
      type: 'zoneCount',
      operator: '<=',
      value: 5,
      zones: ['life'],
      fields: ['self', 'opponent'],
    };

    expect(zoneCountHandler(createState(), condition, 'source-id', '0')).toBe(true);
  });

  it('fails when the aggregated count does not satisfy the threshold', () => {
    const condition: CardCondition = {
      type: 'zoneCount',
      operator: '<=',
      value: 4,
      zones: ['life'],
      fields: ['self', 'opponent'],
    };

    expect(zoneCountHandler(createState(), condition, 'source-id', '0')).toBe(false);
  });

  it('can aggregate multiple zones for only the acting player by default', () => {
    const condition: CardCondition = {
      type: 'zoneCount',
      operator: '==',
      value: 5,
      zones: ['life', 'hand'],
    };

    expect(zoneCountHandler(createState(), condition, 'source-id', '0')).toBe(true);
  });

  it('resolves self and opponent from the supplied player id', () => {
    const condition: CardCondition = {
      type: 'zoneCount',
      operator: '==',
      value: 5,
      zones: ['life'],
      fields: ['self', 'opponent'],
    };

    expect(zoneCountHandler(createState(), condition, 'source-id', '1')).toBe(true);
  });

  it('applies restrictions before counting', () => {
    const condition: CardCondition = {
      type: 'zoneCount',
      operator: '==',
      value: 2,
      zones: ['sidelined'],
      fields: ['self', 'opponent'],
      restrictions: { color: ['red'], type: 'character' },
    };

    expect(zoneCountHandler(createState(), condition, 'source-id', '0')).toBe(true);
  });

  it('can count cards under fielded characters', () => {
    const condition: CardCondition = {
      type: 'zoneCount',
      operator: '==',
      value: 2,
      zones: ['under'],
      fields: ['self'],
    };

    expect(zoneCountHandler(createState(), condition, 'source-id', '0')).toBe(true);
  });
});
