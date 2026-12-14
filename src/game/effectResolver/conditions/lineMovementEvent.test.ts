import { CardCondition } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import { describe, expect, it } from 'vitest';
import { TriggerContext } from '../types';
import { lineMovementEventHandler } from './lineMovementEvent';

describe('lineMovementEventHandler', () => {
  const baseCondition: Extract<CardCondition, { type: 'lineMovementEvent' }> = {
    type: 'lineMovementEvent',
    targetField: 'self',
    from: 'energyLine',
    to: 'frontLine',
    phase: 'attack',
    restrictions: { type: 'character', color: ['blue'] },
  };

  const baseContext: TriggerContext = {
    playerId: '0',
    triggeringCardId: 'moved-card',
    previousZone: 'energyLine',
    destinationZone: 'frontLine',
    phase: 'attack',
  };

  function createStateWithMovedCard() {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'moved-card',
        type: 'character',
        color: 'blue',
      }),
    ];
    G.playerTwoField.frontLine = [
      createTestCard({
        gameCardId: 'opponent-moved-card',
        type: 'character',
        color: 'blue',
      }),
    ];
    return G;
  }

  it('matches the movement event shape, controller scope, and moved-card restrictions', () => {
    const G = createStateWithMovedCard();

    expect(lineMovementEventHandler(G, baseCondition, 'source-card', '0', baseContext)).toBe(true);
  });

  it('rejects missing or incomplete movement context', () => {
    const G = createStateWithMovedCard();

    expect(lineMovementEventHandler(G, baseCondition, 'source-card', '0')).toBe(false);
    expect(
      lineMovementEventHandler(G, baseCondition, 'source-card', '0', {
        playerId: '0',
        previousZone: 'energyLine',
        destinationZone: 'frontLine',
        phase: 'attack',
      }),
    ).toBe(false);
  });

  it('rejects mismatched movement origin, destination, or phase', () => {
    const G = createStateWithMovedCard();

    expect(
      lineMovementEventHandler(G, baseCondition, 'source-card', '0', {
        ...baseContext,
        previousZone: 'frontLine',
      }),
    ).toBe(false);
    expect(
      lineMovementEventHandler(G, baseCondition, 'source-card', '0', {
        ...baseContext,
        destinationZone: 'energyLine',
      }),
    ).toBe(false);
    expect(
      lineMovementEventHandler(G, baseCondition, 'source-card', '0', {
        ...baseContext,
        phase: 'main',
      }),
    ).toBe(false);
  });

  it('matches self, opponent, and any target fields against the moved card owner', () => {
    const G = createStateWithMovedCard();
    const opponentContext: TriggerContext = {
      ...baseContext,
      playerId: '1',
      triggeringCardId: 'opponent-moved-card',
    };

    expect(
      lineMovementEventHandler(
        G,
        { ...baseCondition, targetField: 'self' },
        'source-card',
        '0',
        opponentContext,
      ),
    ).toBe(false);
    expect(
      lineMovementEventHandler(
        G,
        { ...baseCondition, targetField: 'opponent' },
        'source-card',
        '0',
        opponentContext,
      ),
    ).toBe(true);
    expect(
      lineMovementEventHandler(
        G,
        { ...baseCondition, targetField: 'any' },
        'source-card',
        '0',
        opponentContext,
      ),
    ).toBe(true);
  });

  it('rejects missing moved cards and restriction mismatches', () => {
    const G = createStateWithMovedCard();

    expect(
      lineMovementEventHandler(G, baseCondition, 'source-card', '0', {
        ...baseContext,
        triggeringCardId: 'missing-card',
      }),
    ).toBe(false);
    expect(
      lineMovementEventHandler(
        G,
        { ...baseCondition, restrictions: { type: 'event' } },
        'source-card',
        '0',
        baseContext,
      ),
    ).toBe(false);
  });
});
