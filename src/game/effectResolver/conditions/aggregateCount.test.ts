import { CardCondition } from '@core-types';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { aggregateCountHandler } from './aggregateCount';

type AggregateCountCondition = Extract<CardCondition, { type: 'aggregateCount' }>;

function aggregateCondition(value = 2): AggregateCountCondition {
  return {
    type: 'aggregateCount',
    operator: '>=',
    value,
    sources: [
      {
        source: 'fieldCount',
        targetField: 'self',
        zones: ['frontLine', 'energyLine'],
        restrictions: { affinity: 'Spirit Beast' },
      },
      {
        source: 'underCardAggregate',
        targetField: 'self',
        parentZones: ['frontLine', 'energyLine'],
        parentRestrictions: { type: 'character' },
        underCardRestrictions: { visibility: 'hidden' },
      },
    ],
  };
}

describe('Condition: aggregateCount', () => {
  it('passes after summing field cards and hidden under-cards', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        frontLine: [
          createTestCard({
            gameCardId: 'spirit-beast',
            affinities: 'Spirit Beast',
            cardsUnder: [createTestCard({ gameCardId: 'hidden-under', visibility: 'private' })],
          }),
        ],
      }),
    });

    expect(aggregateCountHandler(G, aggregateCondition(), 'source', '0')).toBe(true);
  });

  it('fails when the aggregate total is below threshold', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        frontLine: [createTestCard({ gameCardId: 'spirit-beast', affinities: 'Spirit Beast' })],
      }),
    });

    expect(aggregateCountHandler(G, aggregateCondition(), 'source', '0')).toBe(false);
  });

  it('excludes public under-cards and opponent cards from self sources', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        frontLine: [
          createTestCard({
            gameCardId: 'self-parent',
            cardsUnder: [createTestCard({ gameCardId: 'public-under', visibility: 'public' })],
          }),
        ],
      }),
      playerTwoField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'opponent-spirit-beast', affinities: 'Spirit Beast' }),
          createTestCard({
            gameCardId: 'opponent-parent',
            cardsUnder: [createTestCard({ gameCardId: 'opponent-under', visibility: 'private' })],
          }),
        ],
      }),
    });

    expect(aggregateCountHandler(G, aggregateCondition(), 'source', '0')).toBe(false);
  });

  it('counts hidden under-cards beneath multiple matching parents', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        frontLine: [
          createTestCard({
            gameCardId: 'parent-1',
            cardsUnder: [createTestCard({ gameCardId: 'under-1', visibility: 'private' })],
          }),
        ],
        energyLine: [
          createTestCard({
            gameCardId: 'parent-2',
            cardsUnder: [createTestCard({ gameCardId: 'under-2', visibility: 'private' })],
          }),
        ],
      }),
    });

    expect(aggregateCountHandler(G, aggregateCondition(), 'source', '0')).toBe(true);
  });
});
