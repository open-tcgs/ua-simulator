import { describe, expect, it } from 'vitest';
import { CardAbilitySchema } from '../types/actions/schemas';
import { createTestCard, createTestField, GameTestDriver } from './test';

function setup(actions: unknown[]) {
  const d = new GameTestDriver(undefined, {
    playerField: createTestField({ hand: [], deck: [] }),
    playerTwoField: createTestField({ hand: [], deck: [] }),
  });
  d.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const ability = CardAbilitySchema.parse({ id: 'reveal', timing: 'onPlayed', actions });
  d.addCard(createTestCard({ type: 'event', requiredEnergy: 0, abilities: [ability] }), {
    id: 'source',
    zone: 'hand',
  });
  return d;
}

function seed(
  d: GameTestDriver,
  id: string,
  requiredEnergy = 0,
  player: '0' | '1' = '0',
  alternate?: number,
) {
  d.addCard(
    createTestCard({
      requiredEnergy,
      visibility: 'hidden',
      alternateRequiredEnergy:
        alternate === undefined
          ? undefined
          : [{ zones: ['deck'], color: 'yellow', requiredEnergy: alternate }],
    }),
    { id, zone: 'deck', player },
  );
}

const reveal = { type: 'lookAtTopDeck', lookId: 'mine', visibility: 'reveal', count: 1 };
const bottom = {
  type: 'placeRemainingLookedCards',
  lookId: 'mine',
  destination: 'bottom',
  orderMode: 'keep',
};

describe('public deck reveals', () => {
  it.each([
    [4, 4, undefined, undefined, '0', undefined, undefined],
    [2, 3, undefined, undefined, '1', undefined, undefined],
    [1, 4, 5, undefined, '0', 5, undefined],
    [1, 4, 5, undefined, '1', 1, undefined],
    [4, 1, undefined, 5, '1', undefined, 5],
    [4, 1, undefined, 5, '0', undefined, 1],
    [1, 4, 5, 8, '1', 5, 8],
    [1, 4, 5, 8, '0', 5, 4],
    [1, 4, 1, 4, '1', undefined, undefined],
  ] as const)(
    'compares %i against %i with alternatives %s and %s after both bottom placements',
    async (own, other, alt, otherAlt, winner, ownValue, otherValue) => {
      const comparison = {
        type: 'revealedEnergyComparison',
        lookId: 'mine',
        otherLookId: 'theirs',
      };
      const d = setup([
        reveal,
        bottom,
        { ...reveal, lookId: 'theirs', deckOwner: 'opponent' },
        { ...bottom, lookId: 'theirs' },
        { type: 'draw', count: 1, conditions: [{ ...comparison, operator: '>=' }] },
        {
          type: 'draw',
          count: 1,
          targetPlayer: 'opponent',
          conditions: [{ ...comparison, operator: '<' }],
        },
      ]);
      seed(d, 'own-draw');
      seed(d, 'own-top', own, '0', alt);
      seed(d, 'other-draw', 0, '1');
      seed(d, 'other-top', other, '1', otherAlt);
      expect((await d.playCard('source', 'frontLine')).applied).toBe(true);
      for (const [owner, value, options] of [
        ['0', ownValue, [own, alt]],
        ['1', otherValue, [other, otherAlt]],
      ] as const) {
        if (value === undefined) continue;
        expect(d.stage).toBe('chooseScalar');
        expect(d.G.activeResolution?.scalarChoice?.options).toEqual(options);
        expect(d.field('0').hand).toHaveLength(0);
        expect(d.field('1').hand).toHaveLength(0);
        if (ownValue === 5 && otherValue === 4) {
          await expect(d.submitScalarChoice(value, owner === '0' ? '1' : '0')).rejects.toThrow();
          await expect(d.submitScalarChoice(3, owner)).rejects.toThrow();
          expect(d.stage).toBe('chooseScalar');
        }
        await d.submitScalarChoice(value, owner);
      }
      expect(d.stage).toBe('main');
      expect(d.field('0').deck[0].gameCardId).toBe('own-top');
      expect(d.field('1').deck[0].gameCardId).toBe('other-top');
      expect(d.field('0').hand.map((c) => c.gameCardId)).toEqual(
        winner === '0' ? ['own-draw'] : [],
      );
      expect(d.field('1').hand.map((c) => c.gameCardId)).toEqual(
        winner === '1' ? ['other-draw'] : [],
      );
    },
  );

  it.each(['look', 'reveal'])(
    'rejects missing, private or same-owner results (%s)',
    async (visibility) => {
      const comparison = {
        type: 'revealedEnergyComparison',
        lookId: 'mine',
        operator: '>=',
      };
      const d = setup([
        reveal,
        bottom,
        {
          ...reveal,
          lookId: 'second',
          visibility,
          deckOwner: visibility === 'look' ? 'opponent' : 'self',
        },
        { ...bottom, lookId: 'second' },
        { type: 'draw', count: 1, conditions: [{ ...comparison, otherLookId: 'second' }] },
        { type: 'draw', count: 1, conditions: [{ ...comparison, otherLookId: 'missing' }] },
      ]);
      seed(d, 'other-top', 1, '1');
      seed(d, 'filler');
      seed(d, 'own-top', 4);
      expect((await d.playCard('source', 'frontLine')).applied).toBe(true);
      expect(d.field().hand).toHaveLength(0);
      expect(d.stage).toBe('main');
    },
  );

  it.each([4, 8, 3])('keeps the reveal stable through a draw for declaration %i', async (value) => {
    const match = { type: 'savedScalarComparison', operator: '==', resultKey: 'declared' };
    const d = setup([
      { type: 'chooseScalar', resultKey: 'declared', min: 0, max: 8 },
      reveal,
      {
        type: 'moveLookedCards',
        lookId: 'mine',
        destination: 'hand',
        selectionMin: 1,
        selectionMax: 1,
      },
      { type: 'useLookedCardsResult', lookId: 'mine', source: 'topRevealedCard' },
      { type: 'draw', count: 2, conditions: [match] },
      { ...reveal, lookId: 'later', deckOwner: 'opponent' },
      { ...bottom, lookId: 'later' },
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'sidelined',
        restrictions: { zones: ['hand'], targetField: 'self', minSelection: 1, maxSelection: 1 },
        conditions: [{ ...match, lookId: 'mine' }],
      },
    ]);
    for (const id of ['filler', 'second', 'first']) seed(d, id);
    seed(d, 'different', 3, '1');
    seed(d, 'queen', 4, '0', 8);
    await d.playCard('source', 'frontLine');
    await d.submitScalarChoice(value);
    await d.orderDeck([], ['queen']);
    if (value === 3) {
      expect(d.field().hand.map((c) => c.gameCardId)).toEqual(['queen']);
      expect(d.stage).toBe('main');
      return;
    }
    expect(d.field().hand).toHaveLength(3);
    expect(d.stage).toBe('pickAbilityTarget');
    await d.pickTargets(['second']);
    expect(d.isInZone('second', 'sidelined', '0')).toBe(true);
    expect(d.field().hand).toHaveLength(2);
  });

  it('only lets the other player bottom one public card, then gives the rest to the owner', async () => {
    const d = setup([
      { ...reveal, count: 3 },
      {
        type: 'moveLookedCards',
        lookId: 'mine',
        destination: 'bottom',
        selectionMin: 1,
        selectionMax: 1,
        decisionOwner: 'opponentOfDeckOwner',
      },
      { ...bottom, destination: 'hand' },
    ]);
    for (const id of ['hidden', 'a', 'b', 'c']) seed(d, id);
    await d.playCard('source', 'frontLine');
    await expect(d.orderDeck([], ['b'], 'bottom', { player: '0' })).rejects.toThrow();
    await expect(d.orderDeck([], ['hidden'], 'bottom', { player: '1' })).rejects.toThrow();
    await d.orderDeck([], ['b'], 'bottom', { player: '1' });
    expect(d.field('0').deck.map((c) => c.gameCardId)).toEqual(['b', 'hidden']);
    expect(
      d
        .field('0')
        .hand.map((c) => c.gameCardId)
        .sort(),
    ).toEqual(['a', 'c']);
    expect(d.field('1').hand).toHaveLength(0);
    expect(d.stage).toBe('main');
  });
});

const atLeast = {
  type: 'revealedEnergyComparison',
  lookId: 'mine',
  otherLookId: 'theirs',
  operator: '>=',
};

function compareAction(action: object, otherAlt?: number) {
  const d = setup([
    reveal,
    bottom,
    { ...reveal, lookId: 'theirs', deckOwner: 'opponent' },
    { ...bottom, lookId: 'theirs' },
    action,
  ]);
  seed(d, 'second');
  seed(d, 'first');
  seed(d, 'own-top', 1, '0', 5);
  seed(d, 'other-top', 4, '1', otherAlt);
  return d;
}

function compareDraw(draw: object, otherAlt?: number) {
  return compareAction({ type: 'draw', count: 1, ...draw }, otherAlt);
}

describe('public reveal comparison decisions', () => {
  it.each([1, 5])('uses the owner’s choice of %i for a conditional draw count', async (value) => {
    const d = compareDraw({ conditionalCount: [{ count: 2, conditions: [atLeast] }] });
    await d.playCard('source', 'frontLine');
    expect(d.stage).toBe('chooseScalar');
    await d.submitScalarChoice(value, '0');
    expect(d.field('0').hand).toHaveLength(value === 5 ? 2 : 1);
    expect(d.stage).toBe('main');
  });

  it('skips an irrelevant choice when a later count override already wins', async () => {
    const d = compareDraw({
      conditionalCount: [
        { count: 1, conditions: [atLeast] },
        { count: 2, conditions: [{ type: 'handCount', operator: '>=', value: 0 }] },
      ],
    });
    await d.playCard('source', 'frontLine');
    expect(d.stage).toBe('main');
    expect(d.field('0').hand).toHaveLength(2);
  });

  it('asks for the first reveal before the second with reversed operands', async () => {
    const d = compareDraw(
      { conditions: [{ ...atLeast, lookId: 'theirs', otherLookId: 'mine', operator: '<=' }] },
      8,
    );
    await d.playCard('source', 'frontLine');
    expect(d.G.activeResolution?.scalarChoice?.options).toEqual([1, 5]);
    await d.submitScalarChoice(5, '0');
    expect(d.G.activeResolution?.scalarChoice?.options).toEqual([4, 8]);
    await d.submitScalarChoice(4, '1');
    expect(d.field('0').hand).toHaveLength(1);
    expect(d.stage).toBe('main');
  });

  it.each([0, 1])(
    'only prompts when nested anyOf needs the comparison (minimum hand %i)',
    async (value) => {
      const d = compareDraw({
        conditions: [
          {
            type: 'anyOf',
            conditions: [
              { type: 'anyOf', conditions: [atLeast] },
              { type: 'handCount', operator: '>=', value },
            ],
          },
        ],
      });
      await d.playCard('source', 'frontLine');
      if (value === 1) {
        expect(d.stage).toBe('chooseScalar');
        await d.submitScalarChoice(5, '0');
      }
      expect(d.stage).toBe('main');
      expect(d.field('0').hand).toHaveLength(1);
    },
  );
});

it.each([1, 5])('uses the selected %i energy for conditional BP values', async (energy) => {
  const d = compareAction({
    type: 'modifyBP',
    target: 'all',
    duration: 'turn',
    amount: -1000,
    restrictions: { zones: ['frontLine'], targetField: 'self' },
    conditionalValue: [{ conditions: [atLeast], value: 1000 }],
  });
  d.addCard(createTestCard({ power: 3000 }), { id: 'ally', zone: 'frontLine' });
  await d.playCard('source', 'frontLine');
  expect(d.stage).toBe('chooseScalar');
  await d.submitScalarChoice(energy, '0');
  expect(d.getPower('ally')).toBe(energy === 5 ? 4000 : 2000);
});

it('uses the chosen energy for a restriction alongside a later matching restriction', async () => {
  const d = compareAction({
    type: 'sideline',
    target: 'choice',
    count: 1,
    restrictions: { zones: ['frontLine'], targetField: 'opponent', bpMax: 2000 },
    conditionalRestrictions: [
      { conditions: [atLeast], restrictions: { bpMax: 3000, targetField: 'self' } },
      {
        conditions: [{ type: 'handCount', operator: '>=', value: 0 }],
        restrictions: { targetField: 'opponent' },
      },
    ],
  });
  d.addCard(createTestCard({ power: 3000 }), { id: 'target', player: '1', zone: 'frontLine' });
  await d.playCard('source', 'frontLine');
  expect(d.stage).toBe('chooseScalar');
  await d.submitScalarChoice(5, '0');
  expect(d.stage).toBe('pickAbilityTarget');
  await d.pickTargets(['target']);
  expect(d.isInZone('target', 'sidelined', '1')).toBe(true);
});

it('asks the earlier reveal owner first across guards in a count override', async () => {
  const d = setup([
    reveal,
    bottom,
    ...['theirs', 'later'].flatMap((lookId) => [
      { ...reveal, lookId, deckOwner: 'opponent' },
      { ...bottom, lookId },
    ]),
    { ...reveal, lookId: 'last' },
    { ...bottom, lookId: 'last' },
    {
      type: 'draw',
      count: 1,
      conditionalCount: [
        {
          count: 2,
          conditions: [{ ...atLeast, lookId: 'later', otherLookId: 'last' }, atLeast],
        },
      ],
    },
  ]);
  seed(d, 'draw-second');
  seed(d, 'draw-first');
  seed(d, 'own-fixed', 3);
  seed(d, 'own-choice', 1, '0', 5);
  seed(d, 'their-choice', 1, '1', 5);
  seed(d, 'their-fixed', 3, '1');
  await d.playCard('source', 'frontLine');
  expect(d.stage).toBe('chooseScalar');
  await d.submitScalarChoice(1, '0');
  expect(d.stage).toBe('main');
  expect(d.field('0').hand.map((card) => card.gameCardId)).toEqual(['draw-first']);
});

it.each([1, 5])('uses the first matching BP duration after choosing %i energy', async (energy) => {
  const d = compareAction({
    type: 'modifyBP',
    target: 'all',
    amount: 1000,
    duration: 'attack',
    restrictions: { zones: ['frontLine'], targetField: 'self' },
    conditionalDuration: [
      { conditions: [atLeast], duration: 'untilStartOfNextTurn' },
      { conditions: [{ type: 'handCount', operator: '>=', value: 0 }], duration: 'turn' },
    ],
  });
  d.addCard(createTestCard({ power: 3000 }), { id: 'ally', zone: 'frontLine' });
  await d.playCard('source', 'frontLine');
  expect(d.stage).toBe('chooseScalar');
  await d.submitScalarChoice(energy, '0');
  expect(d.getPower('ally')).toBe(4000);
  await d.advanceTurn('0');
  expect(d.getPower('ally')).toBe(energy === 5 ? 4000 : 3000);
});

it.each(['conditions', 'conditionalCount'])(
  'preserves the admitted action count through a prompt in %s',
  async (field) => {
    const d = setup([
      reveal,
      bottom,
      { ...reveal, lookId: 'theirs', deckOwner: 'opponent' },
      { ...bottom, lookId: 'theirs' },
      { type: 'draw', count: 1 },
      { type: 'draw', count: 2 },
      {
        type: 'draw',
        count: 1,
        executeIfCount: { operator: '==', value: 2 },
        ...(field === 'conditions'
          ? { conditions: [atLeast] }
          : { conditionalCount: [{ conditions: [atLeast], count: 2 }] }),
      },
    ]);
    for (let i = 0; i < 5; i++) seed(d, 'draw-' + i);
    seed(d, 'own-top', 1, '0', 5);
    seed(d, 'other-top', 4, '1');
    await d.playCard('source', 'frontLine');
    expect(d.stage).toBe('chooseScalar');
    expect(d.field('0').hand).toHaveLength(3);
    await d.submitScalarChoice(5, '0');
    expect(d.stage).toBe('main');
    expect(d.field('0').hand).toHaveLength(field === 'conditions' ? 4 : 5);
  },
);
