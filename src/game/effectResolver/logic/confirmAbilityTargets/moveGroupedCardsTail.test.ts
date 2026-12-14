import { resolvedBpDelta } from '../../../attributes/resolvedFieldAttributes';
import { describe, expect, it } from 'vitest';
import { CardAbility, MoveGroupedCardsAction } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../../../test/factories';
import { executeActionStep } from './executeActionStep';

describe('moveGroupedCards confirm tail', () => {
  it('continues into a following lastChosen dynamic BP action', () => {
    const source = createTestCard({ gameCardId: 'source', name: 'Source' });
    const opponent = createTestCard({
      gameCardId: 'opponent',
      name: 'Opponent',
      power: 5000,
    });
    const character = createTestCard({ gameCardId: 'character', type: 'character' });
    const event = createTestCard({ gameCardId: 'event', type: 'event' });

    const moveGrouped: MoveGroupedCardsAction = {
      type: 'moveGroupedCards',
      target: 'choice',
      sourceZone: 'sidelined',
      destinationZone: 'removal',
      selectionRelation: 'equalCounts',
      minPerGroup: 0,
      groups: [{ restrictions: { type: 'character' } }, { restrictions: { type: 'event' } }],
    };
    const ability: CardAbility = {
      id: 'grouped-tail',
      timing: 'onPlayed',
      actions: [
        moveGrouped,
        {
          type: 'modifyBP',
          target: 'lastChosen',
          dynamicCount: {
            source: 'lastActionResultCount',
            baseValue: 0,
            perCount: -500,
          },
          duration: 'turn',
        },
      ],
    };

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [source],
        sidelined: [character, event],
      }),
      playerTwoField: createTestField({
        frontLine: [opponent],
      }),
      activeResolution: {
        ability,
        actionIndex: 0,
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: 'source',
        targets: ['character', 'event'],
        targetHistory: [['opponent']],
      },
      pendingAbilities: [
        {
          ability,
          sourceCardId: 'source',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);

    expect(result).toEqual({ status: 'CONTINUE', initialCount: 1 });
    expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual(['character', 'event']);
    expect(resolvedBpDelta(G, opponent)).toBe(-1000);
    expect(G.activeResolution?.actionIndex).toBe(2);
  });
});
