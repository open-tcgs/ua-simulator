import { CardCondition } from '@core-types';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { allCardsMatchHandler } from './allCardsMatch';

describe('allCardsMatchHandler', () => {
  it('passes when every card in the selected zones matches restrictions', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'goddess-1', affinities: 'Goddess' }),
      createTestCard({ gameCardId: 'goddess-2', affinities: 'WORLDA, Goddess' }),
    ];
    const condition: CardCondition = {
      type: 'allCardsMatch',
      zones: ['frontLine'],
      targetField: 'self',
      restrictions: { type: 'character', affinity: 'Goddess' },
    };

    expect(allCardsMatchHandler(G, condition, 'source', '0')).toBe(true);
  });

  it('fails when any card in the selected zones does not match restrictions', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'goddess-1', affinities: 'Goddess' }),
      createTestCard({ gameCardId: 'non-goddess', affinities: 'WORLDA' }),
    ];
    const condition: CardCondition = {
      type: 'allCardsMatch',
      zones: ['frontLine'],
      targetField: 'self',
      restrictions: { type: 'character', affinity: 'Goddess' },
    };

    expect(allCardsMatchHandler(G, condition, 'source', '0')).toBe(false);
  });

  it('treats an empty selected zone as matching', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [];
    const condition: CardCondition = {
      type: 'allCardsMatch',
      zones: ['frontLine'],
      targetField: 'self',
      restrictions: { type: 'character', affinity: 'Goddess' },
    };

    expect(allCardsMatchHandler(G, condition, 'source', '0')).toBe(true);
  });
});
