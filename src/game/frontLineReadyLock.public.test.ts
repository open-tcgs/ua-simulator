import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

function setup() {
  const d = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
  d.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const source = d.addCard(
    createTestCard({
      requiredEnergy: 0,
      abilities: [
        {
          id: 'lock',
          timing: 'onPlayed',
          actions: [
            {
              type: 'switchState',
              target: 'opponentChoice',
              state: 'resting',
              restrictions: {
                type: 'character',
                targetField: 'opponent',
                zones: ['frontLine'],
                minSelection: 0,
                maxSelection: 1,
              },
            },
            {
              type: 'createStateChangeRestriction',
              target: 'lastChosen',
              restrictionKind: 'preventAutomaticReady',
              fromState: 'resting',
              toState: 'active',
              duringPhases: ['start', 'end'],
              duration: 'whileSourceOnFrontLine',
            },
          ],
        },
        {
          id: 'move-foe',
          timing: 'activateMain',
          actions: [
            {
              type: 'moveToZone',
              target: 'opponentChoice',
              destinationZone: 'energyLine',
              restrictions: {
                targetField: 'opponent',
                zones: ['frontLine'],
                minSelection: 1,
                maxSelection: 1,
              },
            },
          ],
        },
        {
          id: 'return',
          timing: 'activateMain',
          actions: [
            { type: 'moveToZone', target: 'self', destinationZone: 'energyLine' },
            { type: 'moveToZone', target: 'self', destinationZone: 'frontLine' },
          ],
        },
        {
          id: 'blank',
          timing: 'activateMain',
          actions: [{ type: 'suppressAbilities', target: 'self', duration: 'turn' }],
        },
      ],
    }),
    { zone: 'hand' },
  );
  const target = d.addCard(
    createTestCard({
      restForDuration: 0,
      abilities: [
        {
          id: 'ready',
          timing: 'activateMain',
          actions: [{ type: 'switchState', target: 'self', state: 'active' }],
        },
      ],
    }),
    { zone: 'frontLine', player: '1' },
  );
  const other = d.addCard(createTestCard({ restForDuration: 1 }), {
    zone: 'frontLine',
    player: '1',
  });
  return { d, source, target, other };
}
async function lock() {
  const state = setup();
  const { d, source, target } = state;
  await d.playCard(source, 'frontLine');
  await d.pickTargets([target]);
  expect(d.findCard(target)?.restForDuration).toBe(1);
  return state;
}

describe('ready restrictions linked to a front-line provider', () => {
  it('follows only the moved target through its start and end maintenance', async () => {
    const { d, source, target, other } = await lock();
    await d.activateMainAbility(source, 'move-foe');
    await d.pickTargets([target]);
    expect(d.isInZone(target, 'energyLine', '1')).toBe(true);
    await d.advanceTurn('0');
    expect(d.findCard(target)?.restForDuration).toBe(1);
    expect(d.findCard(other)?.restForDuration).toBe(0);
    await d.advanceTurn('1');
    expect(d.findCard(target)?.restForDuration).toBe(1);
  });
  it('allows a main-phase ready', async () => {
    const { d, target } = await lock();
    await d.advanceTurn('0');
    expect(d.findCard(target)?.restForDuration).toBe(1);
    await d.activateMainAbility(target, 'ready', '1');
    expect(d.findCard(target)?.restForDuration).toBe(0);
  });
  it.each(['return', 'blank'])('ends before maintenance on provider %s', async (id) => {
    const { d, source, target } = await lock();
    await d.activateMainAbility(source, id);
    expect(d.isInZone(source, 'frontLine', '0')).toBe(true);
    await d.advanceTurn('0');
    expect(d.findCard(target)?.restForDuration).toBe(0);
  });
});
