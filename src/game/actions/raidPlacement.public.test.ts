import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from '../test';
import { CardAbilitySchema } from '../../types/actions/schemas';

function setup() {
  const driver = new GameTestDriver(undefined, {
    playerField: createTestField({ hand: [], deck: [] }),
  });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const ability = CardAbilitySchema.parse({
    id: 'base-attach',
    timing: 'whenRaidedOn',
    optional: true,
    actions: [
      {
        type: 'placeFromDeck',
        count: 1,
        destinationZone: 'under',
        destinationTarget: 'causalSource',
      },
      { type: 'draw', count: 1, executeIfCount: { operator: '>=', value: 1 } },
    ],
  });
  const base = driver.addCard(createTestCard({ name: 'Base', abilities: [ability] }), {
    id: 'base',
    zone: 'frontLine',
  });
  const raider = driver.addCard(
    createTestCard({
      name: 'Raider',
      requiredEnergy: 0,
      apCost: 1,
      raidTargets: ['Base'],
      keywords: { raid: { name: 'raid', value: 1 } },
      abilities: [{ id: 'raider-draw', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] }],
    }),
    { id: 'raider', zone: 'hand' },
  );
  const decoy = driver.addCard(createTestCard({ name: 'Raider' }), {
    id: 'decoy',
    zone: 'frontLine',
  });
  for (const id of ['bottom', 'third', 'second', 'top']) {
    driver.addCard(createTestCard({ visibility: 'hidden' }), { id, zone: 'deck' });
  }
  return { driver, base, raider, decoy };
}

describe('blind placement by a Raid base', () => {
  it.each([
    { baseFirst: true, accept: true, attachment: 'top' },
    { baseFirst: false, accept: true, attachment: 'second' },
    { baseFirst: true, accept: false, attachment: undefined },
  ])(
    'honors baseFirst=$baseFirst and accept=$accept',
    async ({ baseFirst, accept, attachment }) => {
      const { driver, base, raider, decoy } = setup();
      expect((await driver.raidCard(raider, base, 'frontLine')).applied).toBe(true);
      expect(driver.stage).toBe('orderTriggers');
      const triggers = driver.G.triggerBuffer.map(({ ability }) => ability.timing);
      const order = [triggers.indexOf('whenRaidedOn'), triggers.indexOf('onPlayed')];
      await driver.chooseTriggerOrder(baseFirst ? order : order.reverse());
      expect(driver.resolution?.ability?.timing).toBe('whenRaidedOn');
      expect((await driver.confirmOptional(accept)).applied).toBe(true);
      const under = driver.findCard(raider)?.cardsUnder;
      expect(under).toMatchObject(
        attachment
          ? [{ gameCardId: base }, { gameCardId: attachment, visibility: 'private' }]
          : [{ gameCardId: base }],
      );
      expect(driver.findCard(decoy)?.cardsUnder ?? []).toEqual([]);
      expect(driver.field('0').hand).toHaveLength(accept ? 2 : 1);
      expect(driver.G.turnHistory.events.some((event) => event.type === 'reveal')).toBe(false);
    },
  );
});
