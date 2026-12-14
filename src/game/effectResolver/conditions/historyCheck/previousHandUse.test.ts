import { PlayedCardEventSchema, type GameEvent } from '@core-types';
import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../../../test/factories';
import { previousHandUseHandler } from './previousHandUse';

type Play = Extract<GameEvent, { type: 'playedCard' }>;

function play(cardId: string, handUse: Play['handUse'], playerId = '0'): Play {
  return {
    type: 'playedCard',
    cardId,
    handUse,
    playerId,
    zone: 'frontLine',
    cardType: 'character',
    originalSourceZone: 'hand',
    isRaid: false,
  };
}

const vodka = { name: 'Vodka', requiredEnergy: 3 };
const daiwa = { name: 'Daiwa Scarlet', requiredEnergy: 3 };

describe('previous hand use', () => {
  it('anchors the same physical card to its exact play, even after later play records', () => {
    const G = createTestGameState();
    G.turnHistory.events = [
      play('vodka', vodka),
      play('same-daiwa', daiwa),
      play('same-daiwa', daiwa),
      play('later-vodka', vodka),
    ];
    const condition = {
      type: 'historyCheck',
      value: 'previousHandUse',
      handUseMatch: { name: 'Vodka', beforeSourcePlay: true },
    } as const;
    expect(
      previousHandUseHandler(G, condition, 'same-daiwa', '0', {
        playerId: '0',
        playedCardOccurrence: 1,
      }),
    ).toBe(true);
    expect(
      previousHandUseHandler(G, condition, 'same-daiwa', '0', {
        playerId: '0',
        playedCardOccurrence: 2,
      }),
    ).toBe(false);
    expect(previousHandUseHandler(G, condition, 'same-daiwa', '0')).toBe(false);
  });

  it('skips other players and known placements but stops at an ambiguous old play', () => {
    const G = createTestGameState();
    G.turnHistory.events = [
      play('vodka', vodka),
      play('placement', false),
      play('other', daiwa, '1'),
    ];
    const condition = {
      type: 'historyCheck',
      value: 'previousHandUse',
      handUseMatch: { name: 'Vodka' },
    } as const;
    expect(previousHandUseHandler(G, condition, '', '0')).toBe(true);
    G.turnHistory.events.push(play('ambiguous', undefined));
    expect(previousHandUseHandler(G, condition, '', '0')).toBe(false);
  });

  it('accepts old receipts after serialization and uses the name in effect at the time', () => {
    const G = createTestGameState();
    const legacy = PlayedCardEventSchema.parse(
      JSON.parse(
        JSON.stringify({
          ...play('renamed', undefined),
          provenance: { category: 'rule' },
          cardSnapshot: {
            cardNumber: 'test',
            name: 'Vodka',
            effectiveName: 'Daiwa Scarlet',
            aliases: ['Vodka', 'Another name'],
            type: 'character',
          },
        }),
      ),
    );
    G.turnHistory.events = [legacy];
    const check = (name: string, requiredEnergyMin?: number) =>
      previousHandUseHandler(
        G,
        {
          type: 'historyCheck',
          value: 'previousHandUse',
          handUseMatch: { name, requiredEnergyMin },
        },
        '',
        '0',
      );
    expect(check('Vodka')).toBe(false);
    expect(check('Daiwa Scarlet')).toBe(true);
    expect(check('Another name')).toBe(true);
    expect(check('Daiwa Scarlet', 3)).toBe(false);
  });

  it('uses a placement as the anchor and requires its exact card and controller', () => {
    const G = createTestGameState();
    G.turnHistory.events = [
      play('vodka', vodka),
      play('placed-daiwa', false),
      play('placed-daiwa', false, '1'),
    ];
    const condition = {
      type: 'historyCheck',
      value: 'previousHandUse',
      handUseMatch: { name: 'Vodka', beforeSourcePlay: true },
    } as const;
    expect(
      previousHandUseHandler(G, condition, 'placed-daiwa', '0', {
        playerId: '0',
        playedCardOccurrence: 1,
      }),
    ).toBe(true);
    expect(
      previousHandUseHandler(G, condition, 'placed-daiwa', '0', {
        playerId: '0',
        playedCardOccurrence: 2,
      }),
    ).toBe(false);
    expect(
      previousHandUseHandler(G, condition, 'wrong-card', '0', {
        playerId: '0',
        playedCardOccurrence: 1,
      }),
    ).toBe(false);
  });
});
