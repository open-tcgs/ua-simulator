import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState, GameTestDriver } from './test';
import { BaseCardDefinitionSchema } from '../types/card/schemas';
import { checkCardMatch } from './effectResolver/queries/checkCardMatch';
import { aggregateCountHandler } from './effectResolver/conditions/aggregateCount';

const profile = { zones: 'all', requiredEnergy: 5, color: 'blue' } as const;
function alias() {
  return createTestCard({
    gameCardId: 'alias',
    restForDuration: 0,
    color: 'blue',
    requiredEnergy: 0,
    alternateRequiredEnergy: [profile],
  });
}
describe('all-location required energy', () => {
  it('validates the all-location form and rejects unsupported scopes', () => {
    const schema = BaseCardDefinitionSchema.shape.alternateRequiredEnergy;
    expect(schema.parse([profile])).toEqual([profile]);
    for (const zones of ['hand', ['deck', 'all']])
      expect(schema.safeParse([{ ...profile, zones }]).success).toBe(false);
  });
  it.each(['hand', 'deck', 'life', 'sidelined', 'frontLine', 'energyLine', 'removal'] as const)(
    'matches either identity in %s without changing original energy',
    (zone) => {
      const G = createTestGameState();
      const card = alias();
      G.playerField[zone] = [card];
      const context = { G, playerId: '0' };
      expect(checkCardMatch(card, { energyMin: 5, color: ['blue'] }, context)).toBe(true);
      expect(checkCardMatch(card, { effectiveRequiredEnergyMin: 5 }, context)).toBe(true);
      expect(checkCardMatch(card, { energyMax: 1 }, context)).toBe(true);
      expect(checkCardMatch(card, { energyMin: 1, energyMax: 4 }, context)).toBe(false);
      expect(checkCardMatch(card, { energyMax: 1, effectiveRequiredEnergyMin: 5 }, context)).toBe(
        false,
      );
      expect(checkCardMatch(card, { baseRequiredEnergyMin: 5 }, context)).toBe(false);
      expect(checkCardMatch(card, { baseRequiredEnergyMax: 0 }, context)).toBe(true);
    },
  );
  it('pairs each effective bound with the color of the same profile', () => {
    const card = alias();
    card.color = 'red';
    expect(checkCardMatch(card, { color: ['blue'], effectiveRequiredEnergyMin: 5 })).toBe(true);
    expect(checkCardMatch(card, { color: ['red'], effectiveRequiredEnergyMin: 5 })).toBe(false);
    expect(checkCardMatch(card, { color: ['blue'], effectiveRequiredEnergyMax: 0 })).toBe(false);
    expect(checkCardMatch(card, { color: ['red'], effectiveRequiredEnergyMax: 0 })).toBe(true);
  });
  it('works on detached snapshots and counts one contribution to field thresholds', () => {
    const card = alias();
    expect(checkCardMatch(card, { energyMin: 5 })).toBe(true);
    const G = createTestGameState();
    const played = { ...card, requiredEnergy: 3 };
    G.playerField.frontLine = [played];
    G.playerField.energyLine = [];
    const matches = (value: number) =>
      aggregateCountHandler(
        G,
        {
          type: 'aggregateCount',
          operator: '>=',
          value,
          sources: [
            {
              source: 'zoneAggregate',
              zone: 'field',
              targetField: 'self',
              mode: 'sum',
              property: 'requiredEnergy',
              restrictions: { type: 'character' },
            },
          ],
        },
        'source',
        '0',
      );
    expect(matches(5)).toBe(true);
    expect(matches(6)).toBe(false);
  });
  it('keeps the printed payment for Raid', async () => {
    const d = new GameTestDriver();
    d.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 1);
    const base = d.addCard(createTestCard({ name: 'Base', color: 'blue' }), { zone: 'frontLine' });
    const raid = d.addCard(
      {
        ...alias(),
        apCost: 1,
        raidTargets: ['Base'],
        keywords: { raid: { name: 'raid', value: 1 } },
      },
      { zone: 'hand' },
    );
    await d.raidCard(raid, base, 'frontLine');
    expect(d.findCard(raid)?.raidedCard).toBe(base);
    expect(d.field('0').apAvailable).toBe(0);
  });
  it('plays for printed zero then returns a five-energy character by public choice', async () => {
    const d = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
    d.setTurn('0').updateAvailableAp('0').setLife('0', 5).setLife('1', 5);
    const card = d.addCard(
      {
        ...alias(),
        abilities: [
          {
            id: 'return',
            timing: 'activateMain',
            actions: [
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'hand',
                restrictions: {
                  targetField: 'self',
                  type: 'character',
                  zones: ['frontLine'],
                  energyMin: 5,
                  minSelection: 1,
                  maxSelection: 1,
                },
              },
            ],
          },
        ],
      },
      { zone: 'hand' },
    );
    expect((await d.playCard(card, 'frontLine')).applied).toBe(true);
    await d.activateMainAbility(card, 'return');
    expect(d.resolution?.validTargets).toEqual([card]);
    await d.pickTargets([card], '0');
    expect(d.isInZone(card, 'hand', '0')).toBe(true);
  });
});
