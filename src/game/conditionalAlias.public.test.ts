import { describe, expect, it } from 'vitest';
import type { Card } from '@core-types';
import { createTestCard, GameTestDriver } from './test';
import { checkCardMatch } from './effectResolver/queries/checkCardMatch';
import { cardsUnderCountHandler } from './effectResolver/conditions/cardsUnderCount';
import { matchesSelectionRelation } from './effectResolver/queries/selectionRelation';
import { getEffectiveCardName } from './effectResolver/queries/getEffectiveCardName';
import { BaseCardDefinitionSchema as CardSchema } from '../types/card/schemas';

type Ability = Card['abilities'][number];

function definition(card: Card) {
  const { visibility, ...rest } = card as Card & { visibility?: unknown };
  void visibility;
  return rest;
}

const sadaharuUnder = {
  type: 'cardsUnderCount' as const,
  operator: '>=' as const,
  value: 1,
  restrictions: { name: 'Sadaharu' },
};

function kaguraAbilities(extra: Partial<Ability> = {}): Ability[] {
  return [
    {
      id: 'kagura-continuous-sadaharu',
      timing: 'continuous',
      conditions: [sadaharuUnder],
      conditionalAlias: { name: 'Sadaharu' },
      actions: [{ type: 'modifyBP', target: 'self', amount: 500 }],
      ...extra,
    } as Ability,
  ];
}

function setup() {
  const driver = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  driver.addCard(createTestCard({ name: 'Proof Draw' }), { id: 'proof-draw', zone: 'deck' });
  return driver;
}

type Driver = ReturnType<typeof setup>;

function addKagura(driver: Driver, under: string | undefined, id = 'kagura') {
  return driver.addCard(
    createTestCard({
      name: 'Kagura',
      affinities: 'Yorozuya',
      power: 3500,
      abilities: kaguraAbilities(),
      cardsUnder: under ? [createTestCard({ gameCardId: `${id}-under`, name: under })] : [],
    }),
    { id, zone: 'frontLine' },
  );
}

function addNameProbe(driver: Driver, restrictions: Record<string, unknown>, id = 'probe') {
  return driver.addCard(
    createTestCard({
      name: 'Probe',
      apCost: 0,
      requiredEnergy: 0,
      abilities: [
        {
          id: `${id}-draw`,
          timing: 'onPlayed',
          conditions: [
            {
              type: 'cardExists',
              restrictions: {
                targetField: 'self',
                zones: ['frontLine', 'energyLine'],
                ...restrictions,
              },
            },
          ],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    }),
    { id, zone: 'hand' },
  );
}

async function probeDraws(restrictions: Record<string, unknown>, under: string | undefined) {
  const driver = setup();
  addKagura(driver, under);
  const probe = addNameProbe(driver, restrictions);
  expect((await driver.playCard(probe, 'energyLine')).applied).toBe(true);
  return driver.isInZone('proof-draw', 'hand', '0');
}

describe('conditionalAlias (GNT/1-086 Kagura)', () => {
  it('validates the Kagura-shaped card and rejects malformed declarations', () => {
    const card = createTestCard({ name: 'Kagura', abilities: kaguraAbilities() });
    expect(CardSchema.safeParse(definition(card)).success).toBe(true);
    const bad = createTestCard({
      name: 'Kagura',
      abilities: kaguraAbilities({ conditionalAlias: { name: '  ' } } as Partial<Ability>),
    });
    expect(CardSchema.safeParse(definition(bad)).success).toBe(false);
    const wrongTiming = createTestCard({
      name: 'Kagura',
      abilities: kaguraAbilities({ timing: 'onPlayed' } as Partial<Ability>),
    });
    expect(CardSchema.safeParse(definition(wrongTiming)).success).toBe(false);
  });

  it('adds <Sadaharu> while a <Sadaharu> is under it and keeps <Kagura>', async () => {
    expect(await probeDraws({ name: 'Sadaharu' }, 'Sadaharu')).toBe(true);
    expect(await probeDraws({ name: 'Kagura' }, 'Sadaharu')).toBe(true);
  });

  it('does not add <Sadaharu> when the card under it has another name', async () => {
    expect(await probeDraws({ name: 'Sadaharu' }, 'Kagura')).toBe(false);
    expect(await probeDraws({ name: 'Sadaharu' }, undefined)).toBe(false);
    expect(await probeDraws({ name: 'Kagura' }, 'Kagura')).toBe(true);
  });

  it('gives the +500 BP only while the alias is active', async () => {
    const active = setup();
    const activeKagura = addKagura(active, 'Sadaharu');
    expect(active.getPower(activeKagura)).toBe(4000);

    const inactive = setup();
    const inactiveKagura = addKagura(inactive, 'Kagura');
    expect(inactive.getPower(inactiveKagura)).toBe(3500);
  });

  it('lets an excludeName filter see the conditional alias', async () => {
    expect(await probeDraws({ excludeName: 'Sadaharu', name: 'Kagura' }, 'Sadaharu')).toBe(false);
    expect(await probeDraws({ excludeName: 'Sadaharu', name: 'Kagura' }, 'Kagura')).toBe(true);
  });

  it('counts the conditional alias in distinct card names', async () => {
    const driver = setup();
    addKagura(driver, 'Sadaharu');
    driver.addCard(createTestCard({ name: 'Shimura Shinpachi' }), { zone: 'frontLine' });
    const probe = driver.addCard(
      createTestCard({
        name: 'Probe',
        apCost: 0,
        requiredEnergy: 0,
        abilities: [
          {
            id: 'distinct-draw',
            timing: 'onPlayed',
            conditions: [
              {
                type: 'cardExists',
                operator: '>=',
                count: 3,
                distinctBy: { property: 'effectiveName' },
                restrictions: { targetField: 'self', zones: ['frontLine'] },
              },
            ],
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
      { id: 'distinct-probe', zone: 'hand' },
    );
    expect((await driver.playCard(probe, 'energyLine')).applied).toBe(true);
    // Front line: Kagura (+Sadaharu alias) and Shinpachi => 3 distinct names.
    expect(driver.isInZone('proof-draw', 'hand', '0')).toBe(true);
  });

  it('shares the conditional alias in same-name selection relations', () => {
    const driver = setup();
    const kagura = addKagura(driver, 'Sadaharu');
    const sadaharu = driver.addCard(createTestCard({ name: 'Sadaharu' }), { zone: 'energyLine' });
    const other = driver.addCard(createTestCard({ name: 'Shimura Shinpachi' }), {
      zone: 'energyLine',
    });
    const relation = { type: 'sharedAttribute', attribute: 'name' } as const;
    expect(matchesSelectionRelation(driver.G, relation, [kagura, sadaharu], '0')).toBe(true);
    expect(matchesSelectionRelation(driver.G, relation, [kagura, other], '0')).toBe(false);
  });

  it('lets a Raid card whose raid target is <Sadaharu> Raid onto the aliased Kagura', async () => {
    const driver = setup();
    const kagura = addKagura(driver, 'Sadaharu');
    const raider = driver.addCard(
      createTestCard({
        name: 'Sadaharu Raider',
        apCost: 0,
        requiredEnergy: 0,
        raidTargets: ['Sadaharu'],
        keywords: { raid: { name: 'raid', value: 1 } },
      }),
      { id: 'raider', zone: 'hand' },
    );
    expect((await driver.raidCard(raider, kagura, 'frontLine')).applied).toBe(true);
  });

  it('matches a <Sadaharu> under-card check against an aliased card underneath', () => {
    const driver = setup();
    const aliased = createTestCard({
      gameCardId: 'aliased-under',
      name: 'Kagura',
      abilities: [
        {
          id: 'intrinsic-alias',
          timing: 'continuous',
          conditionalAlias: { name: 'Sadaharu', intrinsic: true },
          actions: [],
        } as Ability,
      ],
    });
    const host = createTestCard({ gameCardId: 'host', name: 'Host', cardsUnder: [aliased] });
    driver.G.playerField.frontLine.push(host);
    const underNamed = (name: string) =>
      cardsUnderCountHandler(
        driver.G,
        { type: 'cardsUnderCount', operator: '>=', value: 1, restrictions: { name } },
        'host',
        '0',
      );
    expect(underNamed('Sadaharu')).toBe(true);
    expect(underNamed('Kagura')).toBe(true);
    expect(underNamed('Shinpachi')).toBe(false);
  });

  it('lets an active name replacement win over a conditional alias', () => {
    const driver = setup();
    const card = createTestCard({
      gameCardId: 'both',
      name: 'Kagura',
      cardsUnder: [createTestCard({ gameCardId: 'both-under', name: 'Sadaharu' })],
      abilities: [
        ...kaguraAbilities(),
        {
          id: 'replace',
          timing: 'continuous',
          nameReplacement: { name: 'DARKRAIDER' },
          actions: [],
        },
      ],
    });
    driver.G.playerField.frontLine.push(card);
    expect(getEffectiveCardName(driver.G, card, '0')).toBe('DARKRAIDER');
    expect(checkCardMatch(card, { name: 'DARKRAIDER' }, { G: driver.G, playerId: '0' })).toBe(true);
    expect(checkCardMatch(card, { name: 'Sadaharu' }, { G: driver.G, playerId: '0' })).toBe(false);
    expect(checkCardMatch(card, { name: 'Kagura' }, { G: driver.G, playerId: '0' })).toBe(false);
  });

  it('does not apply a field-only conditional alias while the card is in hand', () => {
    const driver = setup();
    const card = createTestCard({
      gameCardId: 'hand-kagura',
      name: 'Kagura',
      cardsUnder: [createTestCard({ gameCardId: 'hand-under', name: 'Sadaharu' })],
      abilities: kaguraAbilities(),
    });
    driver.G.playerField.hand.push(card);
    expect(checkCardMatch(card, { name: 'Sadaharu' }, { G: driver.G, playerId: '0' })).toBe(false);
  });
});
