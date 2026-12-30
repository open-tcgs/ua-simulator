import { embeddedTestCard } from '../test/builders';
import { describe, it, expect } from 'vitest';
import { GameTestDriver, createTestCard } from '../test';
import { CardAbilitySchema } from '../../types/actions/schemas';
import { applyRaid } from './stackTopology';

const replacement = {
  id: 'protect',
  timing: 'continuous',
  actions: [],
  conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
  departureReplacement: {
    destinationZone: 'removal',
    optional: true,
    allySideline: { affinity: 'Shishitoren', excludeName: 'Choji Tomiyama', includeRaidBase: true },
  },
};
const name = 'Choji Tomiyama';
const affinities = 'Shishitoren';
type Setup = {
  player?: '0' | '1';
  back?: boolean;
  suppressed?: boolean;
  wrong?: boolean;
  excluded?: boolean;
  plain?: boolean;
  overflow?: boolean;
  cost?: 'target' | 'self';
};
function board(options: Setup = {}) {
  const { player = '1', back, excluded, plain, overflow, cost } = options;
  const d = new GameTestDriver()
    .setTurn('0')
    .setLife('0', 5)
    .setLife('1', 5)
    .updateAvailableAp('0', 2);
  d.addCard(
    createTestCard({
      name,
      affinities,
      abilitiesSuppressed: options.suppressed,
      abilities: [CardAbilitySchema.parse(replacement)],
    }),
    { id: 'provider', zone: back ? 'energyLine' : 'frontLine', player },
  );
  const top = createTestCard({
    abilities: plain
      ? [
          {
            id: 'leave',
            timing: 'onLeavesField',
            conditions: [{ type: 'zoneCheck', checkProperty: 'destinationZone', value: 'removal' }],
            actions: [{ type: 'draw', count: 1 }],
          },
          { id: 'sideline', timing: 'onSidelined', actions: [{ type: 'draw', count: 2 }] },
        ]
      : [],
    gameCardId: 'top',
    name: excluded ? name : 'Jo',
    affinities: options.wrong ? 'Other' : affinities,
    restForDuration: 0,
    power: 2000,
    limitOverflowDestination: overflow ? 'sidelined' : undefined,
  });
  if (cost === 'self')
    top.abilities = [
      CardAbilitySchema.parse({
        id: 'pay',
        timing: 'activateMain',
        cost: { ap: 1, sidelineSelf: true },
        actions: [{ type: 'draw', count: 1 }],
      }),
    ];
  const stack = applyRaid(
    top,
    applyRaid(createTestCard({ gameCardId: 'step' }), createTestCard({ gameCardId: 'base' })),
  );
  d.addCard(plain ? top : embeddedTestCard(stack), { id: 'top', zone: 'frontLine', player });
  d.addCard(createTestCard({ name: 'Jo', affinities }), {
    id: 'other',
    zone: 'energyLine',
    player,
  });
  d.addCard(createTestCard(), { id: 'draw', zone: 'deck' });
  d.addCard(createTestCard(), { id: 'second', zone: 'deck', player: '1' });
  d.addCard(createTestCard(), { id: 'first', zone: 'deck', player: '1' });
  return d;
}
async function threaten(options: Setup = {}, destination = 'sidelined', multi = false) {
  const d = board(options);
  const action =
    destination === 'zero'
      ? { type: 'modifyBP', amount: -5000, duration: 'turn' }
      : { type: 'moveToZone', destinationZone: destination };
  const size = multi ? 2 : 1;
  const ability = CardAbilitySchema.parse({
    id: 'threat',
    timing: 'activateMain',
    actions: [
      {
        ...action,
        target: 'choice',
        restrictions: {
          zones: ['frontLine', 'energyLine'],
          targetField: options.player === '0' ? 'self' : 'opponent',
          minSelection: size,
          maxSelection: size,
        },
      },
      { type: 'draw', count: 1 },
    ],
  });
  d.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'energyLine' });
  await d.activateMainAbility('source');
  await d.pickTargets(multi ? ['top', 'other'] : ['top']);
  return d;
}
describe('optional ally sideline replacement', () => {
  it.each(['0', '1'] as const)(
    'redirects the ally and exact Raid base of player %s, continuing once',
    async (player) => {
      const d = await threaten({ player });
      expect(d.stage).toBe('pickMoveReplacement');
      await expect(d.acceptMoveReplacement('provider', player)).rejects.toThrow(/illegal/);
      await d.acceptMoveReplacement('top', player);
      for (const cardId of ['top', 'base'])
        expect(d.isInZone(cardId, 'removal', player)).toBe(true);
      expect(d.isInZone('step', 'sidelined', player)).toBe(true);
      expect(d.isInZone('draw', 'hand', '0')).toBe(true);
      expect(d.G.turnHistory.events.some((e) => e.type === 'sidelined' && e.cardId === 'top')).toBe(
        false,
      );
      expect(
        d.G.turnHistory.events.filter(
          (e) => e.type === 'movedToZone' && e.cardId === 'top' && e.to === 'removal',
        ),
      ).toHaveLength(1);
    },
  );
  it('declines the first departure and redirects an unraided second ally', async () => {
    const d = await threaten({}, 'sidelined', true);
    await d.declineMoveReplacement('1');
    expect(d.isInZone('top', 'sidelined', '1')).toBe(true);
    expect(d.isInZone('base', 'sidelined', '1')).toBe(true);
    expect(d.resolution?.pendingMoveReplacement?.originalMove.cardId).toBe('other');
    await d.acceptMoveReplacement('other', '1');
    expect(d.isInZone('other', 'removal', '1')).toBe(true);
    expect(d.isInZone('draw', 'hand', '0')).toBe(true);
  });
  it.each([{ back: true }, { excluded: true }, { suppressed: true }, { wrong: true }])(
    'does not apply when %j',
    async (options) => {
      const d = await threaten(options);
      expect(d.isInZone('top', 'sidelined', '1')).toBe(true);
    },
  );
  it('collects two field cost decisions before spending AP or moving either card', async () => {
    const d = board({ player: '0' });
    d.addCard(
      createTestCard({
        abilities: [
          {
            id: 'pay',
            timing: 'activateMain',
            cost: { ap: 1, sidelineTarget: { count: 2, restrictions: { name: 'Jo' } } },
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
      { id: 'payer', zone: 'frontLine' },
    );
    await d.activateMainAbility('payer');
    await d.pickTargets(['top', 'other']);
    await d.acceptMoveReplacement('top', '0');
    expect(d.field('0').apAvailable).toBe(2);
    expect(d.isInZone('top', 'frontLine', '0')).toBe(true);
    await d.declineMoveReplacement('0');
    expect(d.field('0').apAvailable).toBe(1);
    expect(d.isInZone('top', 'removal', '0')).toBe(true);
    expect(d.isInZone('other', 'sidelined', '0')).toBe(true);
    expect(d.isInZone('draw', 'hand', '0')).toBe(true);
  });
  it('reports an unraided removal to onLeavesField and skips onSidelined', async () => {
    const d = await threaten({ plain: true });
    await d.acceptMoveReplacement('top', '1');
    expect(d.isInZone('top', 'removal', '1')).toBe(true);
    expect(d.isInZone('first', 'hand', '1')).toBe(true);
    expect(d.isInZone('second', 'deck', '1')).toBe(true);
  });
  it('rejects an incomplete ally rule', () => {
    expect(
      CardAbilitySchema.safeParse({
        ...replacement,
        departureReplacement: {
          ...replacement.departureReplacement,
          allySideline: { affinity: affinities, excludeName: name },
        },
      }).success,
    ).toBe(false);
  });
  it('ignores a return to hand', async () => {
    const d = await threaten({}, 'hand');
    expect(d.isInZone('top', 'hand', '1')).toBe(true);
  });
  it('redirects BP-zero rule retirement', async () => {
    const d = await threaten({}, 'zero');
    await d.acceptMoveReplacement('top', '1');
    expect(d.isInZone('base', 'removal', '1')).toBe(true);
    expect(d.isInZone('draw', 'hand', '0')).toBe(true);
  });
  it('resumes the interrupted battle exactly once', async () => {
    const d = board();
    d.addCard(createTestCard({ power: 9000, restForDuration: 0 }), {
      id: 'attacker',
      zone: 'frontLine',
    });
    await d.attack('attacker', '0');
    await d.targetLife(0, '1');
    await d.declareBlock('top', '1');
    await d.acceptMoveReplacement('top', '1');
    expect(d.isInZone('base', 'removal', '1')).toBe(true);
    expect(d.G.turnHistory.events.filter((e) => e.type === 'battleResolved')).toHaveLength(1);
  });
  it('redirects only sideline-bound overflow', async () => {
    const d = board({ player: '0', overflow: true });
    for (const id of ['a', 'b']) d.addCard(createTestCard(), { id, zone: 'frontLine' });
    d.addCard(createTestCard({ requiredEnergy: 0, apCost: 1 }), { id: 'incoming', zone: 'hand' });
    await d.playCard('incoming', 'frontLine');
    await d.pickFieldReplacement('top');
    await d.acceptMoveReplacement('top', '0');
    expect(d.isInZone('base', 'removal', '0')).toBe(true);
    expect(d.isInZone('top', 'removal', '0')).toBe(true);
    expect(d.isInZone('incoming', 'frontLine', '0')).toBe(true);
  });
  it.each(['target', 'self'] as const)(
    'asks before paying the %s cost and spends AP once',
    async (cost) => {
      const d = board({ player: '0', cost });
      if (cost === 'target') {
        d.addCard(
          createTestCard({
            abilities: [
              {
                id: 'pay',
                timing: 'activateMain',
                cost: { ap: 1, sidelineTarget: { count: 1, restrictions: { name: 'Jo' } } },
                actions: [{ type: 'draw', count: 1 }],
              },
            ],
          }),
          { id: 'payer', zone: 'frontLine' },
        );
        await d.activateMainAbility('payer');
        await d.pickTargets(['top']);
      } else await d.activateMainAbility('top');
      expect(d.stage).toBe('pickMoveReplacement');
      expect(d.field('0').apAvailable).toBe(2);
      await d.acceptMoveReplacement('top', '0');
      expect(d.isInZone('base', 'removal', '0')).toBe(true);
      expect(d.field('0').apAvailable).toBe(1);
      expect(d.isInZone('draw', 'hand', '0')).toBe(true);
    },
  );
});
