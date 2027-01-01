import { describe, expect, it } from 'vitest';
import type { DynamicCount } from '@core-types';
import { hiddenCardBack } from '../../privateLookView';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { resolveDynamicCount } from './resolveDynamicCount';

const scale = { baseValue: 0, perCount: 1 };
const restrictions = { type: 'event' as const };
const history: DynamicCount[] = [
  { ...scale, source: 'historyCheck', historyType: 'playedCard', restrictions },
  { ...scale, source: 'playedCardHistory', cardType: 'event' },
];

function fixture() {
  const observer = (name: string) =>
    createTestCard({
      gameCardId: name,
      name,
      color: 'yellow',
      type: 'character',
      cardsUnder: [
        createTestCard({ gameCardId: name + '-under', type: 'character', name: 'Genos' }),
      ],
    });
  const card = createTestCard({
    gameCardId: 'played',
    type: 'character',
    name: 'Genos',
    power: 4000,
  });
  const G = createTestGameState({
    playerField: createTestField({
      frontLine: [observer('Terrible Tornado'), observer('Other'), card],
    }),
    fieldEffects: [
      {
        type: 'effectiveCardType',
        effectiveType: 'event',
        targetZones: ['hand', 'under', 'frontLine'],
        restrictions: { type: 'character', name: 'Genos' },
        abilitySourceRestrictions: {
          name: 'Terrible Tornado',
          color: ['yellow'],
          targetField: 'self',
        },
        sourceCardId: 'Terrible Tornado',
        playerId: '0',
        duration: 'turn',
      },
    ],
  });
  return G;
}

describe('ability-scoped dynamic counts', () => {
  it.each(history)(
    'counts recorded types and scopes $source to the observer at play origin',
    (config) => {
      const G = fixture();
      const play = {
        type: 'playedCard' as const,
        playerId: '0',
        cardId: 'played',
        cardType: 'character' as const,
        zone: 'frontLine',
      };
      G.turnHistory.events.push(
        { ...play, originalSourceZone: 'hand' },
        { ...play, originalSourceZone: 'sidelined' },
        { ...play, originalSourceZone: 'sidelined', playedAsTypes: ['event'] },
      );
      expect(resolveDynamicCount(G, '0', config, 'Terrible Tornado')).toBe(2);
      expect(resolveDynamicCount(G, '0', config, 'Other')).toBe(1);
      expect(resolveDynamicCount(G, '0', config)).toBe(1);
      expect(G.turnHistory.events[0]).not.toHaveProperty('playedAsTypes');
    },
  );

  it('uses the source for zone, BP and under-card counts', () => {
    const G = fixture();
    const counts: DynamicCount[] = [
      { ...scale, source: 'zoneAggregate', zone: 'frontLine', mode: 'count', restrictions },
      { ...scale, source: 'highestFieldBp', restrictions },
      { ...scale, source: 'cardsUnderCount', restrictions },
    ];
    const values = (id: string) => counts.map((config) => resolveDynamicCount(G, '0', config, id));
    expect(values('Terrible Tornado')).toEqual([1, 4000, 1]);
    expect(values('Other')).toEqual([0, 0, 0]);
  });

  it.each(['hidden', 'private'] as const)(
    'counts face-down attachment backs with a %s visibility restriction',
    (visibility) => {
      const host = createTestCard({
        gameCardId: 'host',
        cardsUnder: [
          createTestCard({ gameCardId: 'base', visibility: 'public', name: 'Base' }),
          createTestCard({ gameCardId: 'tucked', visibility: 'private', name: 'Tucked' }),
          hiddenCardBack(0, 'host-under'),
        ],
      });
      const G = createTestGameState({ playerField: createTestField({ frontLine: [host] }) });
      const count: DynamicCount = {
        ...scale,
        source: 'cardsUnderCount',
        restrictions: { visibility },
      };

      expect(resolveDynamicCount(G, '0', count, host.gameCardId)).toBe(2);
      expect(
        resolveDynamicCount(
          G,
          '0',
          { ...count, restrictions: { visibility, name: 'Tucked' } },
          host.gameCardId,
        ),
      ).toBe(1);
    },
  );
});
