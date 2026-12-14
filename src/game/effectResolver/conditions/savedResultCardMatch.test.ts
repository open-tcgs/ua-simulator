import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard, createTestTurnHistory } from '../../test/factories';
import { savedResultCardMatchHandler } from './savedResultCardMatch';

describe('savedResultCardMatchHandler', () => {
  it('returns false when resultKey is missing or empty', () => {
    const G = createTestGameState();
    const result = savedResultCardMatchHandler(
      G,
      {
        type: 'savedResultCardMatch',
        resultKey: 'chosenCard',
        restrictions: { type: 'character' },
      },
      'source-id',
      '0',
    );
    expect(result).toBe(false);
  });

  it('uses getLastKnownFieldRequiredEnergy when the matched card has departed field lines', () => {
    const card = createTestCard({
      gameCardId: 'departed-card',
      type: 'character',
      requiredEnergy: 3,
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [card],
      },
      turnHistory: createTestTurnHistory({
        events: [
          {
            type: 'movedToZone',
            cardId: card.gameCardId,
            from: 'frontLine',
            to: 'sidelined',
            playerId: '0',
            phase: 'main',
            currentRequiredEnergyBeforeMove: 5,
          },
        ],
      }),
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        savedActionResults: {
          sidelinedTarget: [card.gameCardId],
        },
      },
    });

    const matchesMin5 = savedResultCardMatchHandler(
      G,
      {
        type: 'savedResultCardMatch',
        resultKey: 'sidelinedTarget',
        restrictions: { energyMin: 5 },
      },
      'source-id',
      '0',
    );
    expect(matchesMin5).toBe(true);

    const matchesMin6 = savedResultCardMatchHandler(
      G,
      {
        type: 'savedResultCardMatch',
        resultKey: 'sidelinedTarget',
        restrictions: { energyMin: 6 },
      },
      'source-id',
      '0',
    );
    expect(matchesMin6).toBe(false);
  });

  it('evaluates printed energy when departed card has no field departure record in turn history', () => {
    const card = createTestCard({
      gameCardId: 'departed-card',
      type: 'character',
      requiredEnergy: 3,
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [card],
      },
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        savedActionResults: {
          sidelinedTarget: [card.gameCardId],
        },
      },
    });

    const matchesMin5 = savedResultCardMatchHandler(
      G,
      {
        type: 'savedResultCardMatch',
        resultKey: 'sidelinedTarget',
        restrictions: { energyMin: 5 },
      },
      'source-id',
      '0',
    );
    expect(matchesMin5).toBe(false);

    const matchesMin3 = savedResultCardMatchHandler(
      G,
      {
        type: 'savedResultCardMatch',
        resultKey: 'sidelinedTarget',
        restrictions: { energyMin: 3 },
      },
      'source-id',
      '0',
    );
    expect(matchesMin3).toBe(true);
  });
});

it('requires a completed play bound to the active result key', () => {
  const card = createTestCard({ gameCardId: 'replayed-card' });
  const G = createTestGameState({
    playerField: { ...createTestGameState().playerField, frontLine: [card] },
    activeResolution: {
      correlationId: 'current',
      savedActionResults: { entry: [card.gameCardId] },
    },
  });
  const raid = {
    type: 'playedCard',
    cardId: card.gameCardId,
    playerId: '0',
    cardType: 'character',
    zone: 'frontLine',
    isRaid: true,
    originalSourceZone: 'removal',
  } as const;
  G.turnHistory.events.push(raid);

  const matches = () =>
    savedResultCardMatchHandler(
      G,
      {
        type: 'savedResultCardMatch',
        resultKey: 'entry',
        playEvent: { fromZone: 'removal', raid: true },
      },
      'source-id',
      '0',
    );
  expect(matches()).toBe(false);
  G.activeResolution!.completedActionResults = {
    entry: {
      kind: 'play',
      entries: [{ cardId: card.gameCardId, fromZone: 'removal', raid: true }],
    },
  };
  expect(matches()).toBe(true);
  G.activeResolution = {
    correlationId: 'next',
    savedActionResults: { entry: [card.gameCardId] },
  };
  expect(matches()).toBe(false);
});
