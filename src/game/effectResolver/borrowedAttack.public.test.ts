import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from '../test';
import type { CardAbility } from '../../types/actions/publicTypes';

const borrow: CardAbility = {
  id: 'borrow-attack',
  timing: 'onAttack',
  oncePerTurn: true,
  actions: [
    {
      type: 'triggerAbility',
      abilityTiming: 'onAttack',
      target: 'choice',
      asSource: true,
      restrictions: {
        targetField: 'self',
        zones: ['frontLine', 'energyLine'],
        type: 'character',
        excludeName: 'Isagi Yoichi',
        minSelection: 0,
        maxSelection: 1,
      },
    },
  ],
};

function powerAbility(
  id: string,
  amount: number,
  timing: 'onAttack' | 'onPlayed' = 'onAttack',
): CardAbility {
  return {
    id,
    timing,
    actions: [{ type: 'modifyBP', target: 'self', amount, duration: 'turn' }],
  };
}

function setup(player: '0' | '1') {
  const opponent = player === '0' ? '1' : '0';
  const driver = new GameTestDriver(undefined, {
    playerField: createTestField({ hand: [], deck: [] }),
    playerTwoField: createTestField({ hand: [], deck: [] }),
  });
  driver.setTurn(player).setLife('0', 5).setLife('1', 5);
  const borrower = driver.addCard(
    createTestCard({
      name: 'Isagi Yoichi',
      power: 4000,
      restForDuration: 0,
      abilities: [borrow],
    }),
    { id: 'borrower', zone: 'frontLine', player },
  );
  const donor = driver.addCard(
    createTestCard({
      name: 'Baro Shoei',
      power: 3000,
      abilities: [
        {
          ...powerAbility('first-borrowed-boost', 1000),
          conditions: [{ type: 'attackCount', value: 1, operator: '==' }],
        },
        {
          ...powerAbility('second-borrowed-boost', 2000),
          cost: { discardRestrictions: { zones: ['hand'] } },
        },
        powerAbility('wrong-timing', 5000, 'onPlayed'),
      ],
      tempAbilities: [powerAbility('granted', 9000)],
    }),
    { id: 'donor', zone: 'energyLine', player },
  );
  const pitch = driver.addCard(createTestCard(), { id: 'pitch', zone: 'hand', player });
  driver.addCard(createTestCard({ aliases: ['Isagi Yoichi'] }), {
    id: 'excluded-isagi',
    zone: 'energyLine',
    player,
  });
  driver.addCard(createTestCard(), {
    id: 'opponent-character',
    zone: 'frontLine',
    player: opponent,
  });
  return { driver, borrower, donor, pitch };
}

function addRaidParticipant(
  driver: GameTestDriver,
  id: string,
  name: string,
  ability: CardAbility,
  zone: 'frontLine' | 'energyLine',
  raid: boolean,
  withAttachment: boolean,
) {
  const attachment = createTestCard({ gameCardId: `${id}-hidden`, visibility: 'private' });
  const base = createTestCard({
    name: `${name} Base`,
    cardsUnder: withAttachment ? [attachment] : [],
  });
  const top = createTestCard({
    name,
    power: 4000,
    restForDuration: 0,
    raidTargets: [base.name],
    keywords: { raid: { name: 'raid', value: 1 } },
    abilities: [
      {
        id: `${id}-raid-activation`,
        timing: 'onPlayed',
        conditions: [{ type: 'isRaided' }],
        actions: [{ type: 'switchState', target: 'self', state: 'active' }],
      },
      ability,
    ],
    cardsUnder: !raid && withAttachment ? [attachment] : [],
  });
  if (raid) driver.addCard(base, { id: `${id}-base`, zone });
  return driver.addCard(top, { id, zone: raid ? 'hand' : zone });
}

async function chooseRaidDonor({
  borrowerRaids,
  donorRaids,
  borrowerHasFaceDown,
}: {
  borrowerRaids: boolean;
  donorRaids: boolean;
  borrowerHasFaceDown: boolean;
}) {
  const driver = new GameTestDriver();
  driver.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const borrower = addRaidParticipant(
    driver,
    'borrower',
    'Isagi Yoichi',
    borrow,
    'frontLine',
    borrowerRaids,
    borrowerHasFaceDown,
  );
  const damage: CardAbility = {
    id: 'raid-attack-damage',
    timing: 'onAttack',
    optional: true,
    conditions: [{ type: 'isRaided' }],
    cost: {
      detachFromUnder: {
        count: 1,
        destinationZone: 'sidelined',
        restrictions: { visibility: 'private' },
      },
    },
    actions: [{ type: 'gainKeyword', keyword: 'damageX', count: 2, target: 'self' }],
  };
  const donor = addRaidParticipant(
    driver,
    'donor',
    'Baro Shoei',
    damage,
    'energyLine',
    donorRaids,
    true,
  );
  if (borrowerRaids) await driver.raidCard(borrower, 'borrower-base', 'frontLine');
  if (donorRaids) await driver.raidCard(donor, 'donor-base', 'energyLine');
  await driver.attack(borrower);
  expect(driver.resolution?.validTargets).toContain(donor);
  expect((await driver.pickTargets([donor])).applied).toBe(true);
  expect(driver.resolution?.validTargets ?? []).not.toContain(donor);
  return { driver, borrower, donor };
}

describe('borrowed When Attacking abilities through a public attack', () => {
  it.each([
    [3000, 5000, 5000],
    [4000, 4000, 4000],
    [4000, 5000, 5500],
  ])(
    'checks a live grant on the %i BP donor and its nested condition on the %i BP borrower',
    async (donorPower, attackerPower, expected) => {
      const driver = new GameTestDriver();
      driver.setLife('0', 5).setLife('1', 5);
      const attacker = driver.addCard(
        createTestCard({
          name: 'Isagi Yoichi',
          power: attackerPower,
          abilities: [borrow],
          restForDuration: 0,
        }),
        { id: 'attacker', zone: 'frontLine' },
      );
      const donor = driver.addCard(
        createTestCard({
          name: 'Donor',
          power: donorPower,
          abilities: [
            {
              id: 'grant',
              timing: 'continuous',
              conditions: [{ type: 'bpMin', operator: '>=', value: 4000 }],
              actions: [
                {
                  type: 'gainAbility',
                  target: 'self',
                  grantedAbility: {
                    id: 'borrow-boost',
                    timing: 'onAttack',
                    conditions: [
                      { type: 'isSource' },
                      { type: 'bpMin', operator: '>=', value: 5000 },
                    ],
                    actions: [{ type: 'modifyBP', target: 'self', amount: 500, duration: 'turn' }],
                  },
                },
              ],
            },
          ],
        }),
        { id: 'donor', zone: 'energyLine' },
      );
      await driver.attack(attacker);
      expect(driver.resolution?.validTargets).toEqual([donor]);
      await driver.pickTargets([donor]);
      expect(driver.getPower(attacker)).toBe(expected);
      expect(driver.getPower(donor)).toBe(donorPower);
    },
  );

  it('cannot borrow the Raid attack text of an unraided donor even when the attacker Raided', async () => {
    const { driver, donor, borrower } = await chooseRaidDonor({
      borrowerRaids: true,
      donorRaids: false,
      borrowerHasFaceDown: true,
    });
    expect(driver.findCard(borrower)?.isRaided).toBe(true);
    expect(driver.findCard(donor)?.isRaided).toBe(false);
    expect(driver.G.combatState.phase).toBe('LIFE_TARGETING');
    expect(driver.resolution?.isPayingCost).toBeFalsy();
    expect(driver.G.combatState.lifeToTarget).toBe(1);
    expect(driver.findCard(borrower)?.cardsUnder?.map((card) => card.gameCardId)).toContain(
      'borrower-hidden',
    );
  });

  it.each([true, false])(
    'checks the donor’s Raid but charges and rewards only the attacker (Raid=%s)',
    async (borrowerRaids) => {
      const { driver, borrower, donor } = await chooseRaidDonor({
        borrowerRaids,
        donorRaids: true,
        borrowerHasFaceDown: true,
      });
      expect(driver.findCard(donor)?.isRaided).toBe(true);
      expect(driver.resolution?.isPayingCost).toBe(true);
      expect(driver.resolution?.validTargets).toEqual(['borrower-hidden']);
      await driver.pickTargets(['borrower-hidden']);

      expect(driver.isInZone('borrower-hidden', 'sidelined', '0')).toBe(true);
      expect(driver.findCard(donor)?.cardsUnder?.map((card) => card.gameCardId)).toContain(
        'donor-hidden',
      );
      expect(driver.G.combatState.attackerCardId).toBe(borrower);
      expect(driver.G.combatState.lifeToTarget).toBe(2);
      await driver.targetLife(0);
      await driver.targetLife(1);
      expect(driver.field('1').life).toHaveLength(3);
    },
  );

  it('cannot spend the Raided donor’s face-down card when the attacker has only a public Raid base', async () => {
    const { driver, donor } = await chooseRaidDonor({
      borrowerRaids: true,
      donorRaids: true,
      borrowerHasFaceDown: false,
    });
    expect(driver.G.combatState.phase).toBe('LIFE_TARGETING');
    expect(driver.resolution?.isPayingCost).toBeFalsy();
    expect(driver.G.combatState.lifeToTarget).toBe(1);
    expect(driver.findCard(donor)?.cardsUnder?.map((card) => card.gameCardId)).toContain(
      'donor-hidden',
    );
  });

  it.each(['0', '1'] as const)(
    'uses player %s’s attacker for counts, effects and cost',
    async (player) => {
      const { driver, borrower, donor, pitch } = setup(player);
      expect((await driver.attack(borrower, player)).applied).toBe(true);
      expect(driver.resolution?.validTargets).toEqual([donor]);
      expect((await driver.pickTargets([donor])).applied).toBe(true);

      expect(driver.getPower(borrower)).toBe(5000);
      expect(driver.getPower(donor)).toBe(3000);
      expect(driver.resolution?.isPayingCost).toBe(true);
      expect(new Set(driver.resolution?.validTargets)).toEqual(
        new Set(driver.field(player).hand.map((card) => card.gameCardId)),
      );
      expect((await driver.pickTargets([pitch])).applied).toBe(true);

      expect(driver.getPower(borrower)).toBe(7000);
      expect(driver.getPower(donor)).toBe(3000);
      expect(driver.isInZone(pitch, 'sidelined', player)).toBe(true);
      expect(driver.findCard(borrower)?.abilities).toEqual([borrow]);
      expect(driver.G.turnHistory.events.filter(({ type }) => type === 'attackDeclared')).toEqual([
        expect.objectContaining({ attackerId: borrower, playerId: player }),
      ]);
    },
  );

  it('accepts zero without dispatching another ability or declaring another attack', async () => {
    const { driver, borrower, donor, pitch } = setup('0');
    expect((await driver.attack(borrower)).applied).toBe(true);
    expect((await driver.pickTargets([])).applied).toBe(true);
    expect(driver.getPower(borrower)).toBe(4000);
    expect(driver.getPower(donor)).toBe(3000);
    expect(driver.isInZone(pitch, 'hand', '0')).toBe(true);
    expect(
      driver.G.turnHistory.events.filter(({ type }) => type === 'attackDeclared'),
    ).toHaveLength(1);
    expect(driver.G.pendingAbilities).toHaveLength(0);
  });

  it('applies draw redirection to a borrowed attack and records the attacker as its source', async () => {
    const driver = new GameTestDriver(undefined, {
      playerField: createTestField({ hand: [], deck: [] }),
      playerTwoField: createTestField({ hand: [], deck: [] }),
    });
    driver.setLife('0', 5).setLife('1', 5);
    const borrower = driver.addCard(
      createTestCard({ name: 'Isagi Yoichi', restForDuration: 0, abilities: [borrow] }),
      { id: 'borrower', zone: 'frontLine' },
    );
    const donor = driver.addCard(
      createTestCard({
        name: 'Donor',
        abilities: [
          {
            id: 'draw',
            timing: 'onAttack',
            actions: [{ type: 'draw', targetPlayer: 'opponent', count: 1 }],
          },
        ],
      }),
      { id: 'donor', zone: 'energyLine' },
    );
    driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'redirect-live',
            timing: 'duringYourTurn',
            actions: [{ type: 'replacementEffect', effectType: 'drawRedirect' }],
          },
        ],
      }),
      { id: 'redirector', zone: 'frontLine' },
    );
    const ownDraw = driver.addCard(createTestCard(), { id: 'own-top', zone: 'deck' });
    const opponentDraw = driver.addCard(createTestCard(), {
      id: 'opponent-top',
      zone: 'deck',
      player: '1',
    });

    await driver.attack(borrower);
    await driver.pickTargets([donor]);

    expect(driver.isInZone(ownDraw, 'hand', '0')).toBe(true);
    expect(driver.isInZone(opponentDraw, 'deck', '1')).toBe(true);
    expect(driver.G.turnHistory.events.filter(({ type }) => type === 'cardsDrawn')).toEqual([
      expect.objectContaining({
        playerId: '0',
        count: 1,
        source: expect.objectContaining({ cardName: 'Isagi Yoichi', timing: 'onAttack' }),
      }),
    ]);
  });
});
