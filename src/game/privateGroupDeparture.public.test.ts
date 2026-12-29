import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState, GameTestDriver } from './test';
import { extractPrivateGroupChildren } from './movement/stackTopology';

function recipient() {
  return createTestCard({
    name: 'Recipient',
    abilities: [
      {
        id: 'take-group',
        timing: 'activateMain',
        actions: [
          {
            type: 'placeUnder',
            target: 'choice',
            count: 1,
            sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
            destinationRestrictions: { zones: ['energyLine'], targetField: 'self' },
            destinationTarget: 'source',
            visibility: 'private',
            transferMode: 'privateGroup',
          },
        ],
      },
      {
        id: 'retire',
        timing: 'activateMain',
        actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'sidelined' }],
      },
    ],
  });
}

function observer() {
  return createTestCard({
    abilities: [
      {
        id: 'watch-attachments',
        timing: 'onSidelined',
        optional: true,
        conditions: [
          { type: 'isNotSource' },
          { type: 'zoneCheck', checkProperty: 'previousZone', value: 'under' },
          { type: 'underCardMovementEvent', to: 'sidelined', previousVisibility: 'private' },
        ],
        actions: [{ type: 'draw', count: 1 }],
      },
    ],
  });
}

describe('private group departure contexts', () => {
  it('extracts buried face-down cards once and clears nested face-up layers from the sidelined base', () => {
    const G = createTestGameState();
    const child = createTestCard({ gameCardId: 'hidden', visibility: 'hidden' });
    const publicLayer = createTestCard({
      gameCardId: 'layer',
      visibility: 'public',
      cardsUnder: [child],
    });
    const base = createTestCard({
      gameCardId: 'base',
      visibility: 'public',
      cardsUnder: [publicLayer],
    });
    const donor = createTestCard({
      gameCardId: 'host',
      isRaided: true,
      raidedCard: 'base',
      cardsUnder: [base],
    });
    expect(extractPrivateGroupChildren(G, donor, G.playerField)).toMatchObject([
      { gameCardId: 'hidden', visibility: 'hidden' },
    ]);
    expect(G.playerField.sidelined).toMatchObject([
      { gameCardId: 'layer', cardsUnder: [] },
      { gameCardId: 'base', cardsUnder: [] },
    ]);
    expect(donor.cardsUnder).toEqual([]);
  });

  it('does not attribute a nested card to the outer field host during ordinary cleanup', async () => {
    const d = new GameTestDriver();
    d.setLife('0', 5).setLife('1', 5).setTurn('0');
    const nested = createTestCard({ gameCardId: 'nested', visibility: 'hidden' });
    const layer = createTestCard({
      gameCardId: 'layer',
      visibility: 'public',
      cardsUnder: [nested],
    });
    const source = d.addCard(
      { ...recipient(), cardsUnder: [layer] },
      { id: 'recipient', zone: 'energyLine' },
    );
    d.addCard(observer(), { id: 'watcher', zone: 'frontLine' });
    await d.activateMainAbility(source, 'retire');
    expect(d.isInZone('nested', 'sidelined', '0')).toBe(true);
    expect(d.stage).toBe('main');
  });

  it.each(['0', '1'] as const)(
    'only observes real departures from the receiving field host for player %s',
    async (player) => {
      const d = new GameTestDriver();
      d.setLife('0', 5).setLife('1', 5).setTurn(player);
      const source = d.addCard(recipient(), { id: 'recipient', zone: 'energyLine', player });
      d.addCard(observer(), { id: 'watcher', zone: 'frontLine', player });
      const hidden = createTestCard({ gameCardId: 'hidden', visibility: 'hidden' });
      const base = createTestCard({
        gameCardId: 'base',
        visibility: 'public',
        cardsUnder: [hidden],
      });
      const donor = d.addCard(
        createTestCard({ name: 'Donor', isRaided: true, raidedCard: 'base', cardsUnder: [base] }),
        { id: 'donor', zone: 'frontLine', player },
      );
      await d.activateMainAbility(source, 'take-group', player);
      await d.pickTargets([donor], player);
      expect(d.stage).toBe('main');
      expect(d.isInZone('base', 'sidelined', player)).toBe(true);
      expect(d.findCard(source)?.cardsUnder).toMatchObject([
        { gameCardId: donor, visibility: 'private' },
        { gameCardId: 'hidden', visibility: 'hidden' },
      ]);
      await d.activateMainAbility(source, 'retire', player);
      expect(d.stage).toBe('resolveAbilities');
      const departures = d.G.pendingAbilities.map(({ context }) => context?.underCardMovement);
      const host = {
        hostCardId: source,
        hostZone: 'energyLine',
        hostOwnerId: player,
        destinationOwnerId: player,
        hostCardSnapshot: { name: 'Recipient' },
        from: 'under',
        to: 'sidelined',
      };
      expect(departures).toMatchObject([
        { ...host, cardId: donor, previousVisibility: 'private' },
        { ...host, cardId: 'hidden', previousVisibility: 'hidden' },
      ]);
      await d.confirmOptional(false, player);
      await d.confirmOptional(false, player);
      expect(d.stage).toBe('main');
    },
  );
});
