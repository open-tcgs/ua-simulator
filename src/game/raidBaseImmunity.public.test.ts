import { describe, it, expect } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import { hasRaidTargets } from './effectResolver/queries/hasRaidTargets';
import { canPlayCard } from './effectResolver/queries/canPlayCard';
import { hasGrantedRaidTargetAbility, isRaidTargetMatch } from '@engine/utils';
import { CardAbilitySchema } from '../types/actions/schemas';

function setup(second = true) {
  const d = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
  d.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const blocked = d.addCard(
    createTestCard({
      name: 'Base',
      restForDuration: 0,
      abilities: [
        {
          id: 'protect',
          timing: 'activateMain',
          actions: [
            { type: 'gainKeyword', target: 'self', keyword: 'cantBeRaided', duration: 'turn' },
          ],
        },
        {
          id: 'upgrade',
          timing: 'activateMain',
          actions: [
            {
              type: 'playCard',
              target: 'choice',
              raid: true,
              restrictions: { zones: ['hand'], name: 'Top' },
              minSelection: 0,
              maxSelection: 1,
              raidOptions: { baseTarget: 'choice' },
            },
          ],
        },
      ],
    }),
    { zone: 'frontLine', id: 'blocked' },
  );
  if (second) d.addCard(createTestCard({ name: 'Base' }), { zone: 'energyLine', id: 'other' });
  const top = d.addCard(
    createTestCard({
      name: 'Top',
      requiredEnergy: 0,
      apCost: 1,
      raidTargets: ['Base'],
      keywords: { raid: { name: 'raid', value: 1 } },
    }),
    { zone: 'hand', id: 'top' },
  );
  for (const player of ['0', '1'] as const)
    for (let i = 0; i < 5; i++)
      d.addCard(createTestCard(), { zone: 'deck', player, id: player + '-deck-' + i });
  const targets = () =>
    hasRaidTargets(d.field('0'), d.findCard(top)!, { G: d.G, playerId: '0' }).map(
      (c) => c.gameCardId,
    );
  return { d, top, blocked, targets };
}

describe('Raid-base immunity', () => {
  it('accepts a turn grant and blocks ordinary, stepped and granted Raid candidates', () => {
    const action = {
      type: 'gainKeyword',
      target: 'self',
      keyword: 'cantBeRaided',
      duration: 'turn',
    };
    expect(
      CardAbilitySchema.parse({ id: 'lock', timing: 'activateMain', actions: [action] }).actions,
    ).toEqual([action]);
    const grant = {
      id: 'allow',
      timing: 'continuous' as const,
      actions: [{ type: 'replacementEffect' as const, effectType: 'raidTarget' as const }],
    };
    const base = createTestCard({
      name: 'Base',
      abilities: [grant],
      keywords: { cantBeRaided: { name: 'cantBeRaided', value: 1 } },
    });
    const top = createTestCard({ raidTargets: ['Base'], steppedRaidTargets: ['Base'] });
    expect(isRaidTargetMatch(top, base)).toBe(false);
    expect(isRaidTargetMatch(top, { ...base, isRaided: true })).toBe(false);
    const withoutKeywords = { ...base, keywords: {} };
    expect(hasGrantedRaidTargetAbility(withoutKeywords, top)).toBe(true);
    expect(hasGrantedRaidTargetAbility(base, top)).toBe(false);
  });
  it('rejects a forged hand Raid without spending AP and still accepts another base', async () => {
    const { d, top, blocked, targets } = setup();
    await d.activateMainAbility(blocked, 'protect');
    expect(targets()).toEqual(['other']);
    const ap = d.field('0').apAvailable;
    await expect(d.raidCard(top, blocked, 'frontLine')).rejects.toThrow(/illegal/);
    expect(d.field('0').apAvailable).toBe(ap);
    expect(d.isInZone(top, 'hand', '0')).toBe(true);
    await d.raidCard(top, 'other', 'energyLine');
    expect(d.findCard(top)?.raidedCard).toBe('other');
  });
  it('revalidates the chosen base during an effect Raid', async () => {
    const { d, top, blocked } = setup();
    await d.activateMainAbility(blocked, 'protect');
    await d.activateMainAbility(blocked, 'upgrade');
    await d.pickTargets([top]);
    await expect(d.raidTarget(blocked, '0')).rejects.toThrow(/illegal/);
    expect(d.isInZone(blocked, 'frontLine', '0')).toBe(true);
    await d.raidTarget('other', '0');
    expect(d.findCard(top)?.raidedCard).toBe('other');
  });
  it('removes the last base until turn end without preventing ordinary play', async () => {
    const { d, top, blocked, targets } = setup(false);
    await d.activateMainAbility(blocked, 'protect');
    expect(targets()).toEqual([]);
    expect(canPlayCard(d.G, d.field('0'), d.findCard(top)!, '0', { playAsRaid: true })).toBe(false);
    expect(canPlayCard(d.G, d.field('0'), d.findCard(top)!, '0', { playAsRaid: false })).toBe(true);
    await d.advanceTurn('0');
    expect(targets()).toEqual([blocked]);
    await d.advanceTurn('1');
    await d.raidCard(top, blocked, 'frontLine');
    expect(d.findCard(top)?.raidedCard).toBe(blocked);
  });
});
