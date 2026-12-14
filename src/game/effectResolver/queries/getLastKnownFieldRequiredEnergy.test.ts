import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestTurnHistory } from '../../test/factories';
import { getLastKnownFieldRequiredEnergy } from './getLastKnownFieldRequiredEnergy';

describe('getLastKnownFieldRequiredEnergy', () => {
  it('returns undefined when no movedToZone event exists for the card', () => {
    const G = createTestGameState();
    expect(getLastKnownFieldRequiredEnergy(G, 'card-1')).toBeUndefined();
  });

  it('returns undefined when movedToZone event has no currentRequiredEnergyBeforeMove', () => {
    const G = createTestGameState({
      turnHistory: createTestTurnHistory({
        events: [
          {
            type: 'movedToZone',
            cardId: 'card-1',
            from: 'hand',
            to: 'frontLine',
            playerId: '0',
            phase: 'main',
          },
        ],
      }),
    });
    expect(getLastKnownFieldRequiredEnergy(G, 'card-1')).toBeUndefined();
  });

  it('returns the most recent field departure required energy', () => {
    const G = createTestGameState({
      turnHistory: createTestTurnHistory({
        events: [
          {
            type: 'movedToZone',
            cardId: 'card-1',
            from: 'frontLine',
            to: 'sidelined',
            playerId: '0',
            phase: 'main',
            currentRequiredEnergyBeforeMove: 4,
          },
          {
            type: 'movedToZone',
            cardId: 'card-2',
            from: 'frontLine',
            to: 'sidelined',
            playerId: '0',
            phase: 'main',
            currentRequiredEnergyBeforeMove: 2,
          },
          {
            type: 'movedToZone',
            cardId: 'card-1',
            from: 'energyLine',
            to: 'sidelined',
            playerId: '0',
            phase: 'main',
            currentRequiredEnergyBeforeMove: 6,
          },
        ],
      }),
    });
    expect(getLastKnownFieldRequiredEnergy(G, 'card-1')).toBe(6);
    expect(getLastKnownFieldRequiredEnergy(G, 'card-2')).toBe(2);
  });
});
