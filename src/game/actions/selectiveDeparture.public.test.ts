import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState, createTestField, GameTestDriver } from '../test';
import { RevealActionSchema, type RevealAction } from '../../types/actions/reveal';
import { getValidTargetsForAction } from '../effectResolver/queries/getValidTargetsForAction';
import { revealHandler } from './reveal';
import { redactPrivateDepartureState } from '../privateDepartureView';

const reveal: RevealAction = {
  type: 'reveal',
  sourceZone: 'under',
  source: 'triggeringDeparture',
  target: 'choice',
  count: 1,
  restrictions: { minSelection: 0, maxSelection: 1 },
  saveResultAs: 'returned',
};

const privateChild = (gameCardId: string) =>
  createTestCard({ gameCardId, cardNumber: 'TEST-CHILD', visibility: 'private' });

function assertPrivatePending(d: GameTestDriver) {
  for (const viewer of ['1', null]) {
    const projected = redactPrivateDepartureState(d.G, viewer);
    expect(projected.activeResolution?.validTargets).toEqual([]);
    expect(projected.activeResolution?.targets).toEqual([]);
    expect(
      projected.activeResolution?.context?.triggeringCardPreviousState?.privateUnderCardIds,
    ).toBeUndefined();
  }
}

function setup(
  children = [
    privateChild('one'),
    privateChild('two'),
    createTestCard({ gameCardId: 'public', visibility: 'public' }),
  ],
) {
  const d = new GameTestDriver(undefined, {
    playerField: createTestField(),
    playerTwoField: createTestField(),
  });
  d.setTurn('0').setLife('0', 5).setLife('1', 5);
  d.addCard(
    createTestCard({
      name: 'Host',
      cardsUnder: children,
      abilities: [
        {
          id: 'retire',
          timing: 'activateMain',
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'sidelined' }],
        },
        {
          id: 'recover',
          timing: 'onSidelined',
          conditions: [{ type: 'isSource' }],
          actions: [
            reveal,
            {
              type: 'moveToZone',
              target: 'savedResult',
              resultKey: 'returned',
              destinationZone: 'hand',
            },
          ],
        },
      ],
    }),
    { zone: 'energyLine', id: 'host' },
  );
  d.addCard(privateChild('decoy'), { zone: 'sidelined', id: 'decoy' });
  d.addCard(createTestCard({ cardsUnder: [privateChild('unrelated')] }), {
    zone: 'frontLine',
    id: 'other',
  });
  return d;
}

describe('up to one captured private attachment', () => {
  it('accepts only a bounded public choice and keeps the all-cards form', () => {
    expect(RevealActionSchema.safeParse(reveal).success).toBe(true);
    expect(
      RevealActionSchema.safeParse({
        type: 'reveal',
        sourceZone: 'under',
        source: 'triggeringDeparture',
      }).success,
    ).toBe(true);
    for (const override of [
      { count: 2 },
      { isPublic: false },
      { target: 'opponentChoice' },
      { target: undefined },
      { sourceZone: 'hand' },
      { destinationZone: 'hand' },
      { restrictions: { minSelection: 0, maxSelection: 2 } },
      { restrictions: { minSelection: 0, maxSelection: 1, name: 'decoy' } },
    ]) {
      expect(RevealActionSchema.safeParse({ ...reveal, ...override }).success).toBe(false);
    }
  });

  it('only offers the captured IDs for the departed host and hides the pending choice', async () => {
    const d = setup();
    await d.activateMainAbility('host', 'retire');
    expect(d.resolution?.validTargets?.slice().sort()).toEqual(['one', 'two']);
    for (const id of ['public', 'decoy', 'host', 'unrelated'])
      await expect(d.pickTarget(id)).rejects.toThrow();
    await d.pickTarget('one');
    await d.pickTarget('two');
    assertPrivatePending(d);
    expect(d.resolution?.targets).toEqual(['two']);
    expect(d.G.turnHistory.events.filter((e) => e.type === 'reveal')).toEqual([]);
    await d.confirmAbilityTargets();
    expect(d.G.turnHistory.events.filter((e) => e.type === 'reveal')).toEqual([
      expect.objectContaining({ cardId: 'two', from: 'sidelined', sourceCardId: 'host' }),
    ]);
    expect(d.isInZone('two', 'hand', '0')).toBe(true);
    for (const id of ['public', 'decoy', 'one', 'host'])
      expect(d.isInZone(id, 'sidelined', '0')).toBe(true);
    expect(d.findCard('other')?.cardsUnder?.[0]?.gameCardId).toBe('unrelated');
  });
  it('allows no recovery and never auto-picks even a single attachment', async () => {
    const d = setup([privateChild('only')]);
    await d.activateMainAbility('host', 'retire');
    expect(d.resolution?.validTargets).toEqual(['only']);
    await d.confirmAbilityTargets();
    expect(d.isInZone('only', 'sidelined', '0')).toBe(true);
    expect(d.field('0').hand).toHaveLength(0);
    expect(d.G.turnHistory.events.some((e) => e.type === 'reveal')).toBe(false);
  });
  it('does not open an empty prompt for a public stack', async () => {
    const d = setup([createTestCard({ gameCardId: 'base', visibility: 'public' })]);
    await d.activateMainAbility('host', 'retire');
    expect(d.stage).toBe('main');
    expect(d.resolution).toBeFalsy();
    expect(d.isInZone('base', 'sidelined', '0')).toBe(true);
  });
  it('rejects stale, forged, and oversized execution without a public reveal or saved identity', () => {
    const G = createTestGameState({
      playerField: createTestField({
        sidelined: [privateChild('one'), privateChild('two'), privateChild('decoy')],
      }),
      activeResolution: {},
    });
    const triggerContext = {
      playerId: '0',
      triggeringCardId: 'host',
      previousZone: 'frontLine',
      destinationZone: 'sidelined',
      triggeringCardPreviousState: { privateUnderCardIds: ['one', 'two', 'gone'] },
    };
    expect(getValidTargetsForAction(G, reveal, '0', 'host', triggerContext)).toEqual([
      'one',
      'two',
    ]);
    expect(getValidTargetsForAction(G, reveal, '0', 'other', triggerContext)).toEqual([]);
    expect(getValidTargetsForAction(G, reveal, '1', 'host', triggerContext)).toEqual([]);
    expect(getValidTargetsForAction(G, reveal, '0', 'host')).toEqual([]);
    for (const chosenTargets of [['decoy'], ['one', 'two'], ['gone'], ['one', 'one']]) {
      expect(
        revealHandler(G, { ...reveal, chosenTargets }, 'host', '0', 0, { triggerContext }),
      ).toMatchObject({ status: 'INVALID' });
      expect(G.activeResolution?.savedActionResults).toBeUndefined();
      expect(G.turnHistory.events.some((e) => e.type === 'reveal')).toBe(false);
    }
  });
});
