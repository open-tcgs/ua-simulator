import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import type { EffectAction } from '../types/actions/publicTypes';

const protection = {
  type: 'replacementEffect',
  effectType: 'sacrificeInstead',
  restrictions: { name: 'Himari Azuma', targetField: 'self' },
  departureCauses: ['opponentEvent'],
  departureDestinations: ['sidelined', 'hand', 'deck', 'removal', 'under', 'life'],
  replacementCost: { resting: true, placeFromHandToSideline: true, sidelineCount: 2 },
} satisfies EffectAction;

type DepartureDestination = 'sidelined' | 'hand' | 'removal' | 'deck' | 'life' | 'under';

function departureAction(destination: DepartureDestination, defender: '0' | '1'): EffectAction {
  const restrictions = {
    name: 'Himari Azuma',
    zones: ['frontLine' as const],
    targetField: defender === '0' ? ('self' as const) : ('opponent' as const),
  };
  if (destination === 'under') {
    return {
      type: 'placeUnder',
      target: 'choice',
      count: 1,
      sourceRestrictions: restrictions,
      destinationRestrictions: { name: 'Host', zones: ['frontLine'], targetField: 'self' },
      visibility: 'public',
    };
  }
  return {
    type: 'moveToZone',
    target: 'choice',
    destinationZone: destination,
    minSelection: 1,
    maxSelection: 1,
    restrictions,
  };
}

type DepartureOptions = {
  destination: DepartureDestination;
  handSize: number;
  resting: boolean;
  cause: 'opponentEvent' | 'opponentCharacter' | 'ownEvent';
};

const departureDefaults: DepartureOptions = {
  destination: 'sidelined',
  handSize: 3,
  resting: false,
  cause: 'opponentEvent',
};

async function threatenHimari(options: Partial<DepartureOptions> = {}) {
  const { destination, handSize, resting, cause } = { ...departureDefaults, ...options };
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 2);
  const defender = cause === 'ownEvent' ? '0' : '1';
  driver.field(defender).hand = [];
  const yachiho = driver.addCard(
    createTestCard({
      name: 'Yachiho Azuma',
      restForDuration: resting ? 1 : 0,
      abilities: [{ id: 'protect-himari', timing: 'continuous', actions: [protection] }],
    }),
    { player: defender, zone: 'energyLine' },
  );
  const himari = driver.addCard(createTestCard({ name: 'Himari Azuma' }), {
    player: defender,
    zone: 'frontLine',
  });
  const hand = Array.from({ length: handSize }, () =>
    driver.addCard(createTestCard(), { player: defender, zone: 'hand' }),
  );
  const draw = driver.addCard(createTestCard(), { player: '0', zone: 'deck' });
  const isEvent = cause !== 'opponentCharacter';
  const source = driver.addCard(
    createTestCard({
      type: isEvent ? 'event' : 'character',
      restForDuration: 0,
      abilities: [
        {
          id: 'depart-himari',
          timing: isEvent ? 'onPlayed' : 'activateMain',
          actions: [departureAction(destination, defender), { type: 'draw', count: 1 }],
        },
      ],
    }),
    { player: '0', zone: isEvent ? 'hand' : 'frontLine' },
  );
  const host =
    destination === 'under'
      ? driver.addCard(createTestCard({ name: 'Host' }), { player: '0', zone: 'frontLine' })
      : undefined;
  if (isEvent) await driver.playCard(source, 'frontLine');
  else await driver.activateMainAbility(source);
  await driver.pickTargets([himari], '0');
  if (host) await driver.pickTargets([host], '0');
  return { driver, yachiho, himari, hand, draw, defender, host } as const;
}

describe('MSS-1-034 paid field departure replacement', () => {
  it.each(['sidelined', 'hand', 'removal', 'deck', 'life', 'under'] as const)(
    'keeps Himari in place instead of moving to %s and resumes the Event',
    async (destination) => {
      const { driver, yachiho, himari, hand, draw } = await threatenHimari({ destination });

      await driver.waitForActivePlayerStage('1', 'pickMoveReplacement');
      const getOffer = () => driver.getStoreState('1').G.activeResolution?.pendingMoveReplacement;
      expect(getOffer()?.replacement.validReplacementCardIds).toEqual(hand);
      expect(
        driver.getStoreState('0').G.activeResolution?.pendingMoveReplacement?.replacement
          .validReplacementCardIds,
      ).toEqual([]);
      await driver.acceptMoveReplacement(hand[0], '1');
      expect(driver.findCard(yachiho)?.restForDuration).toBe(0);
      expect(driver.isInZone(hand[0], 'hand', '1')).toBe(true);
      expect(getOffer()?.selectedPaymentCardIds).toEqual([hand[0]]);
      expect(getOffer()?.replacement.validReplacementCardIds).toEqual(hand.slice(1));
      expect(
        driver.getStoreState('0').G.activeResolution?.pendingMoveReplacement
          ?.selectedPaymentCardIds,
      ).toBeUndefined();
      await driver.acceptMoveReplacement(hand[1], '1');

      expect(driver.findCard(yachiho)?.restForDuration).toBe(1);
      expect(driver.isInZone(himari, 'frontLine', '1')).toBe(true);
      expect(driver.isInZone(hand[0], 'sidelined', '1')).toBe(true);
      expect(driver.isInZone(hand[1], 'sidelined', '1')).toBe(true);
      expect(driver.isInZone(hand[2], 'hand', '1')).toBe(true);
      expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
    },
  );

  it.each(['sidelined', 'under'] as const)(
    'declines after the first selection without paying and moves Himari to %s',
    async (destination) => {
      const { driver, yachiho, himari, hand, draw, host } = await threatenHimari({ destination });
      await driver.acceptMoveReplacement(hand[0], '1');
      await driver.declineMoveReplacement('1');
      expect(driver.findCard(yachiho)?.restForDuration).toBe(0);
      expect(driver.isInZone(hand[0], 'hand', '1')).toBe(true);
      if (host) {
        expect(driver.findCard(host)?.cardsUnder?.map((card) => card.gameCardId)).toEqual([himari]);
      } else {
        expect(driver.isInZone(himari, 'sidelined', '1')).toBe(true);
      }
      expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
    },
  );

  it('does not offer the replacement when Himari loses a battle', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 5).setLife('1', 5);
    const attacker = driver.addCard(createTestCard({ power: 9000, restForDuration: 0 }), {
      player: '0',
      zone: 'frontLine',
    });
    const himari = driver.addCard(
      createTestCard({ name: 'Himari Azuma', power: 3000, restForDuration: 0 }),
      {
        player: '1',
        zone: 'frontLine',
      },
    );
    const yachiho = driver.addCard(
      createTestCard({
        restForDuration: 0,
        abilities: [{ id: 'protect-himari', timing: 'continuous', actions: [protection] }],
      }),
      { player: '1', zone: 'energyLine' },
    );
    await driver.attack(attacker, '0');
    await driver.targetLife(0, '1');
    await driver.declareBlock(himari, '1');
    expect(driver.resolution?.pendingMoveReplacement).toBeUndefined();
    expect(driver.isInZone(himari, 'sidelined', '1')).toBe(true);
    expect(driver.findCard(yachiho)?.restForDuration).toBe(0);
  });

  it.each([
    { handSize: 1 },
    { resting: true },
    { cause: 'opponentCharacter' },
    { cause: 'ownEvent' },
  ] as const)('does not offer an ineligible replacement (%j)', async (setup) => {
    const { driver, himari, defender, draw } = await threatenHimari(setup);
    expect(driver.resolution?.pendingMoveReplacement).toBeUndefined();
    expect(driver.isInZone(himari, 'sidelined', defender)).toBe(true);
    expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
  });
});
