import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../test/factories';
import { addEffectiveTypeHandler } from './addEffectiveType';

describe('addEffectiveTypeHandler', () => {
  it('records a resolving turn-duration type treatment as a field effect', () => {
    const G = createTestGameState();

    expect(
      addEffectiveTypeHandler(
        G,
        {
          type: 'addEffectiveType',
          effectiveType: 'event',
          restrictions: { color: ['purple'], type: 'character' },
          targetZones: ['hand'],
          duration: 'turn',
        },
        'movie-date',
        '0',
        0,
      ),
    ).toBe(1);

    expect(G.fieldEffects).toEqual([
      {
        type: 'effectiveCardType',
        effectiveType: 'event',
        restrictions: { color: ['purple'], type: 'character' },
        targetZones: ['hand'],
        sourceCardId: 'movie-date',
        playerId: '0',
        duration: 'turn',
      },
    ]);
  });

  it('preserves abilitySourceRestrictions on materialized effectiveCardType field effects', () => {
    const G = createTestGameState();

    expect(
      addEffectiveTypeHandler(
        G,
        {
          type: 'addEffectiveType',
          effectiveType: 'event',
          restrictions: { type: 'character' },
          abilitySourceRestrictions: {
            targetField: 'self',
            color: ['yellow'],
            name: ['Terrible Tornado', 'Hellish Blizzard'],
          },
          targetZones: ['hand', 'deck', 'sidelined'],
          duration: 'turn',
        },
        'tornado-promo',
        '0',
        0,
      ),
    ).toBe(1);

    expect(G.fieldEffects).toEqual([
      {
        type: 'effectiveCardType',
        effectiveType: 'event',
        restrictions: { type: 'character' },
        abilitySourceRestrictions: {
          targetField: 'self',
          color: ['yellow'],
          name: ['Terrible Tornado', 'Hellish Blizzard'],
        },
        targetZones: ['hand', 'deck', 'sidelined'],
        sourceCardId: 'tornado-promo',
        playerId: '0',
        duration: 'turn',
      },
    ]);
  });
});
