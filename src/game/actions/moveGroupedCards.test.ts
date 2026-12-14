import { describe, expect, it } from 'vitest';
import { MoveGroupedCardsAction } from '@core-types';
import { createTestCard, createTestGameState } from '../test/factories';
import { moveGroupedCardsHandler } from './moveGroupedCards';
import { getValidMoveGroupedCardTargets } from '../effectResolver/queries';

function action(chosenTargets: string[] = []): MoveGroupedCardsAction {
  return {
    type: 'moveGroupedCards',
    target: 'choice',
    sourceZone: 'sidelined',
    destinationZone: 'removal',
    selectionRelation: 'equalCounts',
    minPerGroup: 0,
    groups: [{ restrictions: { type: 'character' } }, { restrictions: { type: 'event' } }],
    chosenTargets,
  };
}

describe('moveGroupedCards action', () => {
  it('moves equal bucket selections and returns the total moved count', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 'character-1', type: 'character' }),
      createTestCard({ gameCardId: 'character-2', type: 'character' }),
      createTestCard({ gameCardId: 'event-1', type: 'event' }),
      createTestCard({ gameCardId: 'event-2', type: 'event' }),
    ];

    const result = moveGroupedCardsHandler(
      G,
      action(['character-1', 'character-2', 'event-1', 'event-2']),
      'source',
      '0',
      0,
    );

    expect(result).toBe(4);
    expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual([
      'character-1',
      'character-2',
      'event-1',
      'event-2',
    ]);
    expect(G.playerField.sidelined).toHaveLength(0);
  });

  it('rejects uneven bucket selections', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 'character-1', type: 'character' }),
      createTestCard({ gameCardId: 'event-1', type: 'event' }),
      createTestCard({ gameCardId: 'event-2', type: 'event' }),
    ];

    const result = moveGroupedCardsHandler(
      G,
      action(['character-1', 'event-1', 'event-2']),
      'source',
      '0',
      0,
    );

    expect(result).toEqual({ status: 'INVALID', playerId: '0' });
    expect(G.playerField.removal).toHaveLength(0);
    expect(G.playerField.sidelined).toHaveLength(3);
  });

  it('surfaces targets from any configured bucket', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 'character-1', type: 'character' }),
      createTestCard({ gameCardId: 'event-1', type: 'event' }),
      createTestCard({ gameCardId: 'site-1', type: 'site' }),
    ];

    expect(getValidMoveGroupedCardTargets(G, action(), '0', 'source')).toEqual([
      'character-1',
      'event-1',
    ]);
  });

  it('does not surface cards that cannot enter the configured destination field zone', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'energy-prohibited-character',
        type: 'character',
        prohibitedFieldEntryZones: ['energyLine'],
      }),
      createTestCard({ gameCardId: 'energy-legal-character', type: 'character' }),
    ];
    const groupedAction: MoveGroupedCardsAction = {
      ...action(),
      sourceZone: 'frontLine',
      destinationZone: 'energyLine',
      groups: [{ restrictions: { type: 'character' } }],
    };

    expect(getValidMoveGroupedCardTargets(G, groupedAction, '0', 'source')).toEqual([
      'energy-legal-character',
    ]);
  });

  it('resolves otherLine before filtering and counting grouped card moves', () => {
    const G = createTestGameState();
    const prohibited = createTestCard({
      gameCardId: 'no-energy-other-line-grouped',
      type: 'character',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    G.playerField.frontLine = [prohibited];
    const frontToOtherLine: MoveGroupedCardsAction = {
      ...action([prohibited.gameCardId]),
      sourceZone: 'frontLine',
      destinationZone: 'otherLine',
      groups: [{ restrictions: { type: 'character' } }],
    };

    expect(getValidMoveGroupedCardTargets(G, frontToOtherLine, '0', 'source')).toEqual([]);
    expect(moveGroupedCardsHandler(G, frontToOtherLine, 'source', '0', 0)).toBe(0);
    expect(G.playerField.frontLine).toEqual([prohibited]);
    expect(G.playerField.energyLine).toEqual([]);

    const legal = createTestCard({ gameCardId: 'energy-other-line-grouped', type: 'character' });
    G.playerField.energyLine = [legal];
    const energyToOtherLine: MoveGroupedCardsAction = {
      ...action([legal.gameCardId]),
      sourceZone: 'energyLine',
      destinationZone: 'otherLine',
      groups: [{ restrictions: { type: 'character' } }],
    };

    expect(getValidMoveGroupedCardTargets(G, energyToOtherLine, '0', 'source')).toEqual([
      legal.gameCardId,
    ]);
    expect(moveGroupedCardsHandler(G, energyToOtherLine, 'source', '0', 0)).toBe(1);
    expect(G.playerField.energyLine).toEqual([]);
    expect(G.playerField.frontLine).toEqual([prohibited, legal]);
  });
});
