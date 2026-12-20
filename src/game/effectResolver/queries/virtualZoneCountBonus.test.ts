import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getVirtualZoneCountBonus } from './virtualZoneCountBonus';
import { zoneCountHandler } from '../conditions/zoneCount';
import { sidelineCountHandler } from '../conditions/sidelineCount';
import { resolveDynamicCount } from './resolveDynamicCount';

function contributor(id = 'fixtureCP', amount = 1, stackingKey = 'SampleDB SampleDC') {
  return createTestCard({
    gameCardId: id,
    abilities: [
      {
        id: `${id}-bonus`,
        timing: 'continuous',
        actions: [],
        virtualZoneCountBonus: {
          targetZone: 'sidelined',
          countedType: 'event',
          amount,
          stackingKey,
        },
      },
    ],
  });
}

describe('virtual Outside Event count', () => {
  it('works with zero physical Events in both count handlers and dynamic counts', () => {
    const G = createTestGameState();
    G.playerField.energyLine = [contributor()];
    expect(
      zoneCountHandler(
        G,
        {
          type: 'zoneCount',
          zones: ['sidelined'],
          restrictions: { type: 'event' },
          operator: '>=',
          value: 1,
        },
        'source',
        '0',
      ),
    ).toBe(true);
    expect(
      sidelineCountHandler(
        G,
        { type: 'sidelineCount', restrictions: { type: 'event' }, operator: '>=', value: 1 },
        'source',
        '0',
      ),
    ).toBe(true);
    expect(
      resolveDynamicCount(G, '0', {
        source: 'zoneAggregate',
        zone: 'sidelined',
        mode: 'count',
        restrictions: { type: 'event' },
        baseValue: 0,
        perCount: 100,
      }),
    ).toBe(100);
    expect(G.playerField.sidelined).toHaveLength(0);
  });

  it('takes the maximum per stacking key and sums independent keys', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      contributor('a'),
      contributor('b', 2),
      contributor('c', 3, 'different'),
    ];
    expect(getVirtualZoneCountBonus(G, '0', 'sidelined', { type: 'event' })).toBe(5);
  });

  it('respects source conditions, suppression and leaving the field', () => {
    const G = createTestGameState();
    const source = contributor();
    source.abilities[0]!.conditions = [{ type: 'zoneCheck', value: 'frontLine' }];
    G.playerField.energyLine = [source];
    expect(getVirtualZoneCountBonus(G, '0', 'sidelined', { type: 'event' })).toBe(0);
    G.playerField.energyLine = [];
    G.playerField.frontLine = [source];
    expect(getVirtualZoneCountBonus(G, '0', 'sidelined', { type: 'event' })).toBe(1);
    source.suppressionEffects = [{ scope: 'base', duration: 'turn' }];
    expect(getVirtualZoneCountBonus(G, '0', 'sidelined', { type: 'event' })).toBe(0);
    G.playerField.frontLine = [];
    G.playerField.sidelined = [source];
    expect(getVirtualZoneCountBonus(G, '0', 'sidelined', { type: 'event' })).toBe(0);
  });

  it('does not change distinct, unfiltered, named, or opponent counts', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [contributor()];
    expect(getVirtualZoneCountBonus(G, '0', 'sidelined', undefined)).toBe(0);
    expect(getVirtualZoneCountBonus(G, '0', 'sidelined', { type: 'event', name: 'Event' })).toBe(0);
    expect(getVirtualZoneCountBonus(G, '0', 'removal', { type: 'event' })).toBe(0);
    expect(
      zoneCountHandler(
        G,
        {
          type: 'zoneCount',
          fields: ['opponent'],
          zones: ['sidelined'],
          restrictions: { type: 'event' },
          operator: '>=',
          value: 1,
        },
        'source',
        '0',
      ),
    ).toBe(false);
    expect(
      resolveDynamicCount(G, '0', {
        source: 'zoneAggregate',
        zone: 'sidelined',
        mode: 'distinct',
        distinctBy: 'name',
        restrictions: { type: 'event' },
        baseValue: 0,
        perCount: 1,
      }),
    ).toBe(0);
  });
});
